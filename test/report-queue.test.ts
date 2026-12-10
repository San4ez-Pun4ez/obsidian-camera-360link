import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
	buildBugReport,
	deliverBugReport,
	type BugReport,
	type BugReportPoster,
} from "../src/debug/log-buffer";
import {
	MAX_QUEUED_REPORTS,
	REPORT_QUEUE_FLUSH_MS,
	enqueueReport,
	flushReportQueue,
	resolveBugReportEndpoint,
	sanitizeReportQueue,
	toQueuedReport,
	type QueuedReport,
} from "../src/debug/report-queue";
import { DEFAULT_SETTINGS, migrateSettings } from "../src/settings";

/**
 * The 0.8.15 patch is about not losing a report when the receiver is down.
 *
 * Everything worth testing here is pure: what a queue holds, what a flush does
 * with a poster that answers and with one that does not, and how a stored queue is
 * repaired when it is read back. The timer and the settings write in `main.ts` are
 * checked by reading the source, the same way the bug-reporter wiring is checked.
 */

const ROOT = process.cwd();

const FALLBACK = "https://camera-360link-bugs.example.workers.dev";

function sampleReport(summary = "Camera did not open: Timeout"): BugReport {
	return buildBugReport({
		summary,
		origin: "automatic",
		environment: { pluginVersion: "0.8.15", apiVersion: "1.9.0", os: "Windows (desktop)" },
		events: [],
		now: 0,
	});
}

function entry(index: number): QueuedReport {
	return {
		title: "report " + index,
		body: "body " + index,
		queuedAt: index * 1000,
		origin: "automatic",
	};
}

const failing: BugReportPoster = async () => ({ ok: false, error: "ECONNRESET" });

// ---------------------------------------------------------------- filling

test("a report the endpoint refused is kept, with everything a retry needs", async () => {
	const report = sampleReport();
	const delivered = await deliverBugReport(report, failing);
	assert.equal(delivered.status, "failed", "the poster refused, so this is the queued case");

	const queue = enqueueReport([], toQueuedReport(report, "automatic", 1000));

	assert.equal(queue.length, 1);
	assert.equal(queue[0].title, report.title);
	assert.equal(queue[0].body, report.body, "the body is retried as it was built");
	assert.equal(queue[0].origin, "automatic");
	assert.equal(queue[0].queuedAt, 1000);

	const manual = enqueueReport([], toQueuedReport(report, "manual", 2000));
	assert.equal(manual[0].origin, "manual", "the origin survives, so the issue says who pressed");
});

test("the queue holds five reports and drops the oldest", () => {
	let queue: QueuedReport[] = [];
	for (let index = 1; index <= 7; index += 1) queue = enqueueReport(queue, entry(index));

	assert.equal(MAX_QUEUED_REPORTS, 5);
	assert.equal(queue.length, 5);
	assert.equal(queue[0].title, "report 3", "the first two left the queue");
	assert.equal(queue[4].title, "report 7");
});

test("enqueueing does not change the array it was given", () => {
	const original: QueuedReport[] = [entry(1)];
	const next = enqueueReport(original, entry(2));

	assert.equal(original.length, 1, "the stored value is replaced, never mutated");
	assert.equal(next.length, 2);
});

// ---------------------------------------------------------------- flushing

test("a flush that goes through empties the queue", async () => {
	let posts = 0;
	const accepting: BugReportPoster = async () => {
		posts += 1;
		return { ok: true, status: 201, issueUrl: "https://github.com/o/r/issues/" + posts };
	};

	const result = await flushReportQueue([entry(1), entry(2)], accepting);

	assert.equal(posts, 2, "the queue is sent one report at a time");
	assert.equal(result.sent, 2);
	assert.equal(result.failed, 0);
	assert.deepEqual(result.remaining, []);
	assert.deepEqual(result.issues, ["https://github.com/o/r/issues/1", "https://github.com/o/r/issues/2"]);
});

test("a poster that keeps failing leaves every report in the queue", async () => {
	const queue = [entry(1), entry(2)];
	const result = await flushReportQueue(queue, failing);

	assert.equal(result.sent, 0);
	assert.equal(result.failed, 2);
	assert.equal(result.remaining.length, 2);
	assert.deepEqual(
		result.remaining.map((item) => item.title),
		["report 1", "report 2"],
		"the order is preserved",
	);
});

test("only the reports that failed stay, and they keep their place", async () => {
	let call = 0;
	const everyOther: BugReportPoster = async () => {
		call += 1;
		return call === 2 ? { ok: false, status: 503 } : { ok: true, status: 201 };
	};

	const result = await flushReportQueue([entry(1), entry(2), entry(3)], everyOther);

	assert.equal(result.sent, 2);
	assert.equal(result.failed, 1);
	assert.deepEqual(
		result.remaining.map((item) => item.title),
		["report 2"],
	);
});

test("an empty queue is a flush that costs nothing", async () => {
	let posts = 0;
	const result = await flushReportQueue([], async () => {
		posts += 1;
		return { ok: true, status: 201 };
	});

	assert.equal(posts, 0);
	assert.deepEqual(result, { remaining: [], sent: 0, failed: 0, issues: [] });
});

test("the queue is retried every fifteen minutes", () => {
	assert.equal(REPORT_QUEUE_FLUSH_MS, 900000);
});

// ---------------------------------------------------------------- the endpoint

test("an empty or malformed endpoint falls back to the built-in one", () => {
	assert.equal(resolveBugReportEndpoint("", FALLBACK), FALLBACK);
	assert.equal(resolveBugReportEndpoint("   ", FALLBACK), FALLBACK);
	assert.equal(resolveBugReportEndpoint("camera-360link-bugs.example.workers.dev", FALLBACK), FALLBACK);
	assert.equal(resolveBugReportEndpoint("ftp://relay.example.net/bug", FALLBACK), FALLBACK, "http(s) only");
});

test("a valid endpoint is used exactly as it was typed, trimmed", () => {
	assert.equal(
		resolveBugReportEndpoint("https://relay.example.net/bug", FALLBACK),
		"https://relay.example.net/bug",
	);
	assert.equal(
		resolveBugReportEndpoint("  http://127.0.0.1:8787/bug  ", FALLBACK),
		"http://127.0.0.1:8787/bug",
		"a local relay on plain http has to work too",
	);
});

// ---------------------------------------------------------------- storage

test("a stored queue is repaired on load", () => {
	const stored = [
		"junk",
		null,
		{ title: "", body: "no title" },
		{ title: "no body", body: "" },
		{ title: "kept", body: "body", queuedAt: 5, origin: "automatic" },
		{ title: "unknown origin", body: "body", origin: "somewhere" },
	];

	const queue = sanitizeReportQueue(stored);

	assert.equal(queue.length, 2, "only the entries that can be posted survive");
	assert.equal(queue[0].title, "kept");
	assert.equal(queue[0].queuedAt, 5);
	assert.equal(queue[1].origin, "manual", "an unknown origin is treated as a manual report");
	assert.deepEqual(sanitizeReportQueue(undefined), []);
	assert.deepEqual(sanitizeReportQueue("nonsense"), []);
});

test("a stored queue longer than the cap is cut to the newest five", () => {
	const stored = Array.from({ length: 9 }, (_, index) => ({
		title: "report " + (index + 1),
		body: "body",
		queuedAt: index,
		origin: "automatic",
	}));

	const queue = sanitizeReportQueue(stored);

	assert.equal(queue.length, MAX_QUEUED_REPORTS);
	assert.equal(queue[0].title, "report 5");
	assert.equal(queue[4].title, "report 9");
});

test("the new settings default to the built-in endpoint and an empty queue", () => {
	assert.equal(DEFAULT_SETTINGS.bugReportUrl, "");
	assert.deepEqual(DEFAULT_SETTINGS.reportQueue, []);
});

test("the migration keeps a real endpoint, drops junk, and survives a missing value", () => {
	assert.equal(
		migrateSettings({ bugReportUrl: "https://relay.example.net/bug " }).bugReportUrl,
		"https://relay.example.net/bug",
	);
	assert.equal(migrateSettings({ bugReportUrl: 42 }).bugReportUrl, "");
	assert.equal(migrateSettings({}).bugReportUrl, "");

	const queue = migrateSettings({
		reportQueue: [
			{ title: "a", body: "b", queuedAt: 1, origin: "automatic" },
			{ nope: true },
		],
	}).reportQueue;

	assert.equal(queue.length, 1);
	assert.equal(queue[0].title, "a");
	assert.deepEqual(migrateSettings({ reportQueue: "broken" }).reportQueue, []);
});

// ---------------------------------------------------------------- the wiring

test("both send paths of the reporter keep a report that did not arrive", () => {
	const source = readFileSync(join(ROOT, "src/debug/bug-reporter.ts"), "utf8");

	assert.ok(source.includes("onUndelivered"), "the reporter hands a failed report to its caller");
	assert.ok(source.includes('return this.deliver(report, "manual")'), "the manual path goes through it");
	assert.ok(source.includes('return this.deliver(report, "automatic")'), "the automatic path does too");
	assert.ok(
		source.includes('if (result.status === "failed" && this.deps.onUndelivered)'),
		"only a failed delivery is kept: a sent report must not be queued as well",
	);
});

test("the plugin retries the queue on a timer and clears it on unload", () => {
	const source = readFileSync(join(ROOT, "src/main.ts"), "utf8");

	assert.ok(source.includes("REPORT_QUEUE_FLUSH_MS"), "the interval is the published constant");
	assert.ok(source.includes("window.setInterval("), "the timer is a real interval");
	assert.ok(source.includes("window.clearInterval("), "and it is cleared");
	assert.ok(source.includes('"report_queued"'), "a queued report is a debug event");
	assert.ok(source.includes('"queue_flush"'), "so is a flush");
	assert.ok(source.includes('"queue_flush_failed"'), "and a flush where nothing went out");
	assert.ok(source.includes("notice.reportsSent"), "a successful retry says how many arrived");
	assert.ok(source.includes("settings.debugMode"), "a queue restored from disk is still gated by the switch");
});

test("the settings tab exposes the endpoint field", () => {
	const source = readFileSync(join(ROOT, "src/ui/SettingsTab.ts"), "utf8");

	assert.ok(source.includes("settings.debugEndpoint"), "the field is drawn in the debug section");
	assert.ok(source.includes("bugReportUrl"), "and writes the setting the plugin reads");
});
