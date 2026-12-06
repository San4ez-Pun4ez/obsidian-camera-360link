import { test } from "node:test";
import { strict as assert } from "node:assert";
import {
	buildReportBody,
	extractLastStep,
	extractStarted,
	isReportInProgress,
} from "../src/diagnostics-body";

const LINES = ["# Camera 360Link diagnostics", "", "- started: 2026-12-06T18:30:00.000Z", "", "## Cameras found: 2"];
const STARTED = "2026-12-06T18:30:00.000Z";

test("a finished report has no in-progress marker", () => {
	const body = buildReportBody(LINES, STARTED, "writing the final report", true);
	assert.equal(body, LINES.join("\n"));
	assert.equal(isReportInProgress(body), false);
	assert.equal(extractStarted(body), null);
	assert.equal(extractLastStep(body), null);
});

test("an in-progress report carries the start stamp and the last step", () => {
	const body = buildReportBody(LINES, STARTED, "camera 3 of 8: Insta360 Link 2 Pro", false);
	assert.equal(isReportInProgress(body), true);
	assert.equal(extractStarted(body), STARTED);
	assert.equal(extractLastStep(body), "camera 3 of 8: Insta360 Link 2 Pro");
});

test("the marker is appended, never mixed into the report content", () => {
	const body = buildReportBody(LINES, STARTED, "starting", false);
	assert.ok(body.startsWith(LINES.join("\n")), "content is untouched at the beginning");
	assert.ok(body.indexOf("run in progress") > body.indexOf("## Cameras found"), "marker is last");
});

test("a step containing a comma does not break parsing", () => {
	const step = "camera list written, 8 device(s)";
	const body = buildReportBody(LINES, STARTED, step, false);
	assert.equal(extractLastStep(body), step);
	assert.equal(extractStarted(body), STARTED);
});

test("a step containing a colon and brackets survives", () => {
	const step = "camera 8 of 8: Sony Camera (Imaging Edge)";
	const body = buildReportBody(LINES, STARTED, step, false);
	assert.equal(extractLastStep(body), step);
});

test("an empty or junk body is not treated as in progress", () => {
	assert.equal(isReportInProgress(""), false);
	assert.equal(isReportInProgress("plain report, no marker"), false);
	assert.equal(extractStarted(""), null);
	assert.equal(extractLastStep("plain report, no marker"), null);
});

test("build then parse round-trips for an empty line list", () => {
	const body = buildReportBody([], STARTED, "starting", false);
	assert.equal(isReportInProgress(body), true);
	assert.equal(extractStarted(body), STARTED);
	assert.equal(extractLastStep(body), "starting");
});
