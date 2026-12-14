import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
	SINGLE_ATTEMPT_TIMEOUT_MS,
	describeConstraints,
	shortenDeviceId,
	startSingleOpen,
	stopTracksQuietly,
} from "../src/capture/stream-fallback";
import {
	BUG_REPORT_COOLDOWN_MS,
	BugCooldown,
	DebugLog,
	MAX_LOG_EVENTS,
	bugSignature,
	buildBugReport,
	failureSignature,
	deliverBugReport,
	formatEvent,
} from "../src/debug/log-buffer";
import { DEFAULT_SETTINGS, migrateSettings } from "../src/settings";

/**
 * The 0.8.6 patch has three testable halves, and only one of them needs Obsidian:
 *
 * 1. the camera deadlines are constants and one pure function, so the ladder budget
 *    can be asserted exactly — the bug being fixed was a live timeout of 7002 ms,
 *    which is a number, not a behaviour;
 * 2. the bug reporter's pure core (ring buffer, report format, flood guard,
 *    delivery outcome) is covered with a fake poster;
 * 3. the pieces that import Obsidian — the endpoint, the token header, `Platform` —
 *    are checked by reading `src/debug/bug-reporter.ts`, the same way the gallery
 *    renderer's wiring is checked.
 */

const ROOT = process.cwd();

// ---------------------------------------------------------------- camera deadlines

test("the first camera attempt gets fifteen seconds", () => {
	assert.equal(FIRST_ATTEMPT_TIMEOUT_MS, 15000);
	assert.equal(attemptBudget(0, FIRST_ATTEMPT_TIMEOUT_MS), 15000);
});

test("a fallback attempt gets ten seconds, not seventy percent of ten", () => {
	assert.equal(FALLBACK_ATTEMPT_TIMEOUT_MS, 10000);
	assert.equal(attemptBudget(1, FIRST_ATTEMPT_TIMEOUT_MS), 10000);
	assert.equal(attemptBudget(2, FIRST_ATTEMPT_TIMEOUT_MS), 10000);
});

test("a shorter base deadline scales the whole ladder down", () => {
	// the tests pass a few milliseconds; that must not turn into ten real seconds
	assert.equal(attemptBudget(0, 30), 30);
	assert.equal(attemptBudget(1, 30), 20);
	assert.ok(attemptBudget(2, 300) <= 300);
	assert.ok(attemptBudget(3, 0) >= 1, "a zero budget would spin without waiting");
});

test("the published timeout constant is the fifteen second one", async () => {
	// the module is imported for its constant only: no navigator call happens here
	const stream = await import("../src/capture/stream");
	assert.equal(stream.OPEN_TIMEOUT_MS, 15000);
	assert.equal(stream.TOTAL_OPEN_BUDGET_MS, 60000, "worst case of the 0.8.9 ladder, rounded up");
});

test("a real ladder waits the budget it was given, and prefers a working camera", async () => {
	const opened: number[] = [];
	const result = await openWithFallback(
		{ deviceId: "cam-1", width: 1920, height: 1080 },
		async () => {
			opened.push(1);
			return { getTracks: () => [] } as unknown as MediaStream;
		},
		FIRST_ATTEMPT_TIMEOUT_MS,
	);

	assert.equal(result.status, "ok");
	assert.equal(opened.length, 1);
	assert.equal(result.attempts.length, 1);
	assert.equal(result.attempts[0].outcome, "ok");
	assert.ok(result.attempts[0].afterMs >= 0, "every attempt is timed");
});

test("the log of a failed ladder carries the constraints and the timing of each attempt", async () => {
	const result = await openWithFallback(
		{ deviceId: "abcdef1234567890", width: 3840, height: 2160 },
		() => new Promise<MediaStream>(() => {
			/* never settles */
		}),
		20,
	);

	assert.equal(result.status, "busy");
	/*
	 * Two silent attempts in a row end the ladder in 0.8.10, so a wedged stack leaves
	 * a short log on purpose. The rungs below were never tried, which is what keeps the
	 * report readable and the panel free for half a minute less.
	 */
	assert.equal(result.attempts.length, 2, "safe-start and device: the silence stopped the ladder");

	assert.equal(result.attempts[0].id, "safe-start");
	assert.ok(result.attempts[0].constraints.includes("1280×720"), "the first ask is the cheap one");
	assert.ok(result.attempts[0].constraints.includes("deviceId:abcdef12…"), "the id is shortened");
	assert.equal(result.attempts[0].constraints.includes("abcdef1234567890"), false, "the full id stays out");

	assert.equal(result.attempts[1].id, "device");
	if (result.status === "busy") {
		assert.equal(result.wedge, true);
		assert.deepEqual(result.unfinished, ["device-low", "bare"]);
	}
	for (const attempt of result.attempts) assert.ok(attempt.afterMs >= 0);
});

test("a failure keeps its name in the detail and the browser's words in the message", async () => {
	const result = await openWithFallback(
		{ deviceId: "cam-1", width: 3840, height: 2160 },
		async () => {
			const error = new Error("Cannot satisfy constraints");
			error.name = "OverconstrainedError";
			throw error;
		},
		1000,
	);

	assert.equal(result.status, "error");
	assert.equal(result.attempts[0].detail, "OverconstrainedError");
	assert.equal(result.attempts[0].message, "Cannot satisfy constraints");
});

test("constraints are described without leaking the device id", () => {
	assert.equal(shortenDeviceId(""), "none");
	assert.equal(shortenDeviceId("short"), "short…");
	assert.equal(shortenDeviceId("0123456789abcdef"), "01234567…");

	assert.equal(describeConstraints({ video: true }), "video: true (any camera)");
	assert.equal(describeConstraints({ video: {} }), "video: device: wildcard");
	assert.ok(
		describeConstraints({ video: { deviceId: { exact: "abcdef12345" }, width: { ideal: 1280 } } }).includes(
			"1280",
		),
	);
});

test("a late stream is released, so the next press finds the device free", async () => {
	let stopped = 0;
	const fake = {
		getTracks: () => [
			{
				stop: () => {
					stopped += 1;
				},
			},
		],
	} as unknown as MediaStream;

	stopTracksQuietly(fake);
	assert.equal(stopped, 1);
	assert.equal(stopTracksQuietly(null), undefined, "nothing to stop is not an error");

	let release: ((stream: MediaStream) => void) | null = null;
	const handle = startSingleOpen(
		{ width: 640, height: 480 },
		() =>
			new Promise<MediaStream>((resolve) => {
				if (!release) release = resolve;
			}),
		10,
	);

	const closed = await handle.promise;
	assert.equal(closed.status, "timeout", "the deadline answered first");

	if (release) (release as (stream: MediaStream) => void)(fake);
	await new Promise((resolve) => setTimeout(resolve, 10));
	assert.ok(stopped >= 1, "the abandoned request released its tracks");
});

// ---------------------------------------------------------------- the ring buffer

test("the buffer holds three hundred events and drops the oldest", () => {
	assert.equal(MAX_LOG_EVENTS, 300);

	let clock = 1000;
	const log = new DebugLog({ now: () => (clock += 1) });
	for (let i = 0; i < 350; i += 1) log.record("camera", "event " + i, { index: i });

	assert.equal(log.size, 300);
	const snapshot = log.snapshot();
	assert.equal(snapshot.length, 300);
	assert.equal(snapshot[0].message, "event 50", "the first fifty fell off");
	assert.equal(snapshot[299].message, "event 349");
});

test("a snapshot is a copy, so a later event cannot rewrite a report", () => {
	const log = new DebugLog({ now: () => 5 });
	log.record("camera", "one", { width: 640 });
	const first = log.snapshot();
	log.record("camera", "two");

	assert.equal(first.length, 1);
	assert.equal(first[0].data.width, 640);
	assert.equal(log.recent(1)[0].message, "two", "recent() keeps the newest");
	assert.equal(log.recent(0).length, 2, "zero means everything here");
});

test("clearing empties the buffer", () => {
	const log = new DebugLog();
	log.record("plugin", "loaded");
	log.clear();
	assert.equal(log.size, 0);
	assert.deepEqual(log.snapshot(), []);
});

test("an event line is timestamp, kind, message and sorted fields", () => {
	const line = formatEvent({
		at: new Date(2026, 11, 8, 10, 0, 5, 123).getTime(),
		kind: "camera",
		message: "attempt full: timeout",
		data: { budget: 15000, tookMs: 15002 },
	});

	assert.equal(line, "10:00:05.123 [camera] attempt full: timeout | budget=15000 tookMs=15002");
});

// ---------------------------------------------------------------- the report

const ENVIRONMENT = {
	pluginVersion: "0.8.6",
	apiVersion: "1.9.0",
	os: "Windows (desktop)",
	camera: "Insta360 Link 2 Pro",
};

function sampleReport() {
	const log = new DebugLog({ now: () => 0 });
	log.record("camera", "devices listed", { count: 2, labels: "Insta360 Link 2 Pro | Integrated Camera" });
	log.record("camera", "attempt full: timeout", { budget: 15000, tookMs: 15002, constraints: "video: 3840×2160 ideal" });
	log.record("camera", "open failed: Timeout", { message: "no answer from getUserMedia after 15002 ms" });

	return buildBugReport({
		summary: "Camera did not open: Timeout (Insta360 Link 2 Pro)",
		origin: "automatic",
		environment: ENVIRONMENT,
		events: log.snapshot(),
		details: ["requested: 3840×2160", "cameras listed: 2"],
		now: new Date(2026, 11, 8, 10, 0, 30).getTime(),
	});
}

test("the title names the plugin, its version and the failure", () => {
	const report = sampleReport();
	assert.equal(report.title, "Camera 360Link 0.8.6: Camera did not open: Timeout (Insta360 Link 2 Pro)");
});

test("a long title is trimmed rather than posted whole", () => {
	const report = buildBugReport({
		summary: "x".repeat(400),
		origin: "manual",
		environment: ENVIRONMENT,
		events: [],
	});
	assert.ok(report.title.length <= 120, "title is " + report.title.length + " characters");
	assert.ok(report.title.endsWith("…"));
});

test("the body carries the environment, the details and the timeline", () => {
	const body = sampleReport().body;

	assert.ok(body.includes("### What happened"));
	assert.ok(body.includes("Camera did not open: Timeout"));
	assert.ok(body.includes("- origin: automatic"));
	assert.ok(body.includes("- operating system: Windows (desktop)"));
	assert.ok(body.includes("- Obsidian api: 1.9.0"));
	assert.ok(body.includes("- camera: Insta360 Link 2 Pro"));
	assert.ok(body.includes("- requested: 3840×2160"));
	assert.ok(body.includes("### Event log (3 event(s), newest last)"));
	assert.ok(body.includes("[camera] attempt full: timeout"));
	assert.ok(body.includes("```text"));
	assert.ok(body.includes("```"), "the fence is closed");
});

test("the report says what it does not contain", () => {
	const body = sampleReport().body;
	assert.ok(body.includes("### What is not in this report"));
	assert.ok(body.includes("No note titles, no note contents, no file paths and no settings values."));
});

test("an empty buffer still renders a usable report", () => {
	const report = buildBugReport({
		summary: "manual report",
		origin: "manual",
		environment: { pluginVersion: "0.8.6", apiVersion: "unknown", os: "Linux (desktop)" },
		events: [],
	});
	assert.ok(report.body.includes("(the buffer was empty)"));
	assert.equal(report.body.includes("- camera:"), false, "no camera line without a camera");
});

// ---------------------------------------------------------------- the flood guard

test("the cooldown is fifteen minutes", () => {
	assert.equal(BUG_REPORT_COOLDOWN_MS, 900000);
});

test("the same failure is reported once per window", () => {
	const cooldown = new BugCooldown();
	const signature = bugSignature("Camera did not open: Timeout (Insta360 Link 2 Pro)");

	assert.equal(cooldown.shouldAllow(signature, 1000), true);
	cooldown.remember(signature, 1000);
	assert.equal(cooldown.shouldAllow(signature, 1000 + 899999), false, "fourteen minutes later it is still suppressed");
	assert.equal(cooldown.shouldAllow(signature, 1000 + 900000), true, "fifteen minutes later it may go again");
});

test("a different failure is not silenced by the first one", () => {
	const cooldown = new BugCooldown();
	cooldown.remember(bugSignature("Camera did not open: Timeout"), 1000);
	assert.equal(cooldown.shouldAllow(bugSignature("Camera did not open: NotReadableError"), 1000), true);
});

test("the camera signature is the label plus the error name", () => {
	const first = failureSignature("Insta360 Link 2 Pro", "AbortError");

	assert.equal(first, failureSignature("Insta360 Link 2 Pro", "AbortError"));
	assert.equal(
		failureSignature("Camera 10057", "AbortError"),
		failureSignature("Camera 12000", "AbortError"),
		"numbers are folded, so the timing of a run cannot split the signature",
	);
	assert.notEqual(
		failureSignature("Insta360 Link 2 Pro", "AbortError"),
		failureSignature("Insta360 Link 2 Pro", "Timeout"),
		"a timeout and an abort are different verdicts",
	);
	assert.notEqual(
		first,
		failureSignature("Insta360 Link 2 Pro", "NotReadableError"),
		"a different error is a different problem",
	);
	assert.notEqual(
		first,
		failureSignature("Integrated Camera", "AbortError"),
		"a different camera is a different problem",
	);
	assert.equal(failureSignature("", ""), "unknown camera: error");
});

test("the signature folds numbers, so two timeouts are one problem", () => {
	assert.equal(
		bugSignature("no answer from getUserMedia after 7002 ms"),
		bugSignature("no answer from getUserMedia after 15002 ms"),
	);
	assert.equal(bugSignature("Camera   did not open:\nTimeout"), "camera did not open: timeout");
});

test("a reset forgets everything, and the window is readable", () => {
	const cooldown = new BugCooldown(1000);
	cooldown.remember("x", 10);
	assert.equal(cooldown.lastSentAt("x"), 10);
	assert.equal(cooldown.window, 1000);
	cooldown.reset();
	assert.equal(cooldown.shouldAllow("x", 11), true);
});

// ---------------------------------------------------------------- delivery

test("a successful post reports the issue that was created", async () => {
	const result = await deliverBugReport({ title: "t", body: "b" }, async () => ({
		ok: true,
		status: 201,
		issueUrl: "https://github.com/o/r/issues/7",
	}));

	assert.deepEqual(result, { status: "sent", httpStatus: 201, issueUrl: "https://github.com/o/r/issues/7" });
});

test("an http error is reported with its status", async () => {
	const result = await deliverBugReport({ title: "t", body: "b" }, async () => ({ ok: false, status: 422 }));

	assert.equal(result.status, "failed");
	assert.equal(result.httpStatus, 422);
	assert.equal(result.error, "HTTP 422");
});

test("a poster that throws does not escape as an exception", async () => {
	const result = await deliverBugReport({ title: "t", body: "b" }, async () => {
		throw new Error("network down");
	});

	assert.equal(result.status, "failed");
	assert.ok((result.error ?? "").includes("network down"));
});

test("the payload given to the poster is exactly the title and the body", async () => {
	let seen: { title: string; body: string } | null = null;
	await deliverBugReport({ title: "the title", body: "the body" }, async (payload) => {
		seen = payload;
		return { ok: true, status: 200 };
	});

	assert.deepEqual(seen, { title: "the title", body: "the body" });
});

// ---------------------------------------------------------------- the setting

test("automatic bug reports are off on a fresh install", () => {
	assert.strictEqual(DEFAULT_SETTINGS.debugMode, false);
});

test("a stored opt-in survives the migration, a broken value falls back to off", () => {
	assert.equal(migrateSettings({ debugMode: true }).debugMode, true);
	assert.equal(migrateSettings({ debugMode: "yes" }).debugMode, false);
	assert.equal(migrateSettings({}).debugMode, false);
	assert.equal(migrateSettings(null).debugMode, false);
});

// ---------------------------------------------------------------- the obsidian half

test("the endpoint is the exact address the two literals build", () => {
	const source = readFileSync(join(ROOT, "src/debug/bug-reporter.ts"), "utf8");
	const match = /BUG_REPORT_ENDPOINT\s*=\s*\n?\s*"([^"]+)"\s*\+\s*"([^"]+)"/.exec(source);

	assert.ok(match, "the endpoint must stay a two-part concatenation");
	assert.equal(match[1] + match[2], "https://camera-360link-bugs.aleksandrkuzminsatel.workers.dev");
	assert.equal(match[2].startsWith("aleksandrkuzminsatel"), true, "the host is the second part");
});

test("the request is a POST with the token header and a json body", () => {
	const source = readFileSync(join(ROOT, "src/debug/bug-reporter.ts"), "utf8");

	assert.ok(source.includes('export const BUG_REPORT_TOKEN_HEADER = "X-Bug-Token"'), "the header name");
	assert.ok(source.includes("c360-bug-key-2026-12-08"), "the token value");
	assert.ok(source.includes("requestUrl("), "the Obsidian request API, not fetch");
	assert.ok(source.includes('method: "POST"'));
	assert.ok(source.includes("headers: { [BUG_REPORT_TOKEN_HEADER]: BUG_REPORT_TOKEN }"));
	assert.ok(source.includes("body: JSON.stringify(payload)"));
	assert.ok(source.includes("throw: false"), "a 4xx has to be data, not an exception");
});

test("the platform comes from Platform, not from the user agent", () => {
	const source = readFileSync(join(ROOT, "src/debug/bug-reporter.ts"), "utf8");

	assert.ok(source.includes("Platform.isWin"));
	assert.ok(source.includes("Platform.isMacOS"));
	assert.ok(source.includes("Platform.isLinux"));
	assert.ok(source.includes("Platform.isMobile"));
	for (const forbidden of ["navigator.userAgent", "navigator.platform", "navigator.language", "navigator.oscpu"]) {
		assert.equal(source.includes(forbidden), false, forbidden + " must not appear");
	}
});

test("a camera failure writes the ladder into the buffer before it sends anything", () => {
	const source = readFileSync(join(ROOT, "src/debug/bug-reporter.ts"), "utf8");

	assert.ok(source.includes("async reportCameraFailure("));
	assert.ok(source.includes('this.record("camera", "attempt "'));
	assert.ok(source.includes("tookMs: attempt.afterMs"));
	assert.ok(source.includes("constraints: attempt.constraints"));
	assert.ok(source.includes("return this.autoSend("), "the failure goes through the cooldown");
});

test("nothing is sent unless the user enabled it", () => {
	const source = readFileSync(join(ROOT, "src/debug/bug-reporter.ts"), "utf8");
	assert.ok(source.includes('if (!this.enabled) return { status: "skipped" };'));
});
