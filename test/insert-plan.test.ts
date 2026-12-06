import { test } from "node:test";
import { strict as assert } from "node:assert";
import {
	applyPlan,
	buildEmbed,
	findAnchorTag,
	findSection,
	normalizeHeading,
	planInsertAfterLine,
	planInsertion,
} from "../src/insert-plan";
import type { CollectionCameraSettings } from "../src/settings";
import type { Shot } from "../src/types";

const HEADING = "Camera Captures";
const TAG = "<!-- camera-captures -->";

const BLOCK = [
	"![[Camera Captures/Project/Note (2026-01-01 10-00-00) #1.jpg|400]]",
	"![[Camera Captures/Project/Note (2026-01-01 10-00-05) #2.jpg|400]]",
].join("\n");

const wikilink400 = { embedStyle: "wikilink", embedWidth: 400 } as unknown as CollectionCameraSettings;

function insertAtSection(source: string): string {
	const lines = source.split("\n");
	const section = findSection(lines, HEADING);
	if (!section) throw new Error("section must be found");
	return applyPlan(lines, planInsertion(lines, section, BLOCK)).join("\n");
}

function insertAfterTag(source: string): string {
	const lines = source.split("\n");
	const index = findAnchorTag(lines, TAG);
	if (index < 0) throw new Error("anchor must be found");
	return applyPlan(lines, planInsertAfterLine(lines, index, BLOCK)).join("\n");
}

/** the block must have exactly one blank line on both sides */
function assertSpaced(result: string): void {
	const lines = result.split("\n");
	const first = lines.findIndex((line) => line.startsWith("![[Camera Captures/"));
	assert.notEqual(first, -1, "block must be present");
	assert.equal(lines[first - 1].trim(), "", "blank line before the block");
	assert.equal(lines[first + 2].trim(), "", "blank line after the block");
}

test("heading comparison ignores emoji, case and punctuation", () => {
	assert.equal(normalizeHeading("## 📷 Camera Captures"), normalizeHeading("## camera captures"));
	assert.equal(normalizeHeading("### CAMERA   captures!"), normalizeHeading(HEADING));
});

test("section with existing photos and a rule right after them", () => {
	const source = [
		"## 📷 Camera Captures",
		"![[old-1.jpg]]",
		"![[old-2.jpg]]",
		"---",
		"## Notes",
		"* text",
	].join("\n");

	const result = insertAtSection(source);
	const lines = result.split("\n");

	assert.equal(lines[0], "## 📷 Camera Captures");
	assert.equal(lines[1], "![[old-1.jpg]]", "existing photo kept");
	assert.equal(lines[2], "![[old-2.jpg]]", "existing photo kept");
	assert.equal(lines[3], "", "blank line separates old and new");
	assert.ok(lines[4].includes("#1.jpg"));
	assert.ok(lines[5].includes("#2.jpg"));
	assert.equal(lines[6], "", "blank line before the rule");
	assert.equal(lines[7], "---", "rule not swallowed");
	assert.equal(lines[8], "## Notes");
});

test("section without a blank line before the rule", () => {
	const source = ["# Title", "", "## Camera Captures", "", "old.jpg", "---", ""].join("\n");
	const result = insertAtSection(source);
	assertSpaced(result);
	assert.ok(result.includes("old.jpg"));
});

test("empty section", () => {
	const source = ["# Title", "", "## Camera Captures", "", "---", ""].join("\n");
	assertSpaced(insertAtSection(source));
});

test("section bounded by the next heading", () => {
	const source = ["# Title", "", "## Camera Captures", "", "old.jpg", "", "## Next", ""].join("\n");
	const result = insertAtSection(source);
	assertSpaced(result);
	assert.ok(result.includes("## Next"));
});

test("section at the end of the file", () => {
	const source = ["# Title", "", "## Camera Captures", "", "old.jpg"].join("\n");
	assertSpaced(insertAtSection(source));
});

test("subsection inside the section does not cut it short", () => {
	const source = ["## Camera Captures", "", "### Part", "", "old.jpg", "", "---", ""].join("\n");
	const result = insertAtSection(source);
	assertSpaced(result);
	assert.ok(result.indexOf("old.jpg") < result.indexOf("#1.jpg"), "appended after existing content");
});

test("frontmatter does not end a section that starts after it", () => {
	const source = ["---", "tags: demo", "---", "", "## Camera Captures", "", "---", ""].join("\n");
	const lines = source.split("\n");
	const section = findSection(lines, HEADING);
	if (!section) throw new Error("section must be found");
	assert.equal(lines[section.start].trim(), "## Camera Captures");
});

test("anchor tag is found by substring", () => {
	const lines = ["# Note", "text", TAG, "tail"];
	assert.equal(findAnchorTag(lines, TAG), 2);
	assert.equal(findAnchorTag(lines, "<!-- missing -->"), -1);
	assert.equal(findAnchorTag(lines, ""), -1);
});

test("anchor with a blank line after it", () => {
	const source = [TAG, "", "existing content"].join("\n");
	const result = insertAfterTag(source);
	const lines = result.split("\n");

	assert.equal(lines[0], TAG, "anchor preserved");
	assert.equal(lines[1], "", "blank after the anchor");
	assert.ok(lines[2].includes("#1.jpg"));
	assert.ok(lines[3].includes("#2.jpg"));
	assert.equal(lines[4], "", "blank before the following text");
	assert.equal(lines[5], "existing content");
});

test("anchor followed immediately by text", () => {
	const source = [TAG, "existing content"].join("\n");
	const result = insertAfterTag(source);
	assertSpaced(result);
	assert.ok(result.startsWith(TAG));
	assert.ok(result.indexOf("existing content") > result.indexOf("#2.jpg"));
});

test("anchor at the end of the file", () => {
	const source = ["# Note", TAG].join("\n");
	const result = insertAfterTag(source);
	const lines = result.split("\n");
	assert.equal(lines[0], "# Note");
	assert.equal(lines[1], TAG);
	assert.equal(lines[2], "");
	assert.ok(lines[3].includes("#1.jpg"));
	assert.ok(lines[4].includes("#2.jpg"));
});

test("paths already in the note are filtered out", () => {
	const shots = [{ finalPath: "Camera Captures/Project/Note #1.jpg" }] as unknown as Shot[];
	const source = "## Camera Captures\n\n![[Camera Captures/Project/Note #1.jpg|400]]\n";
	const fresh = shots.filter((shot) => !source.includes(shot.finalPath));
	assert.equal(fresh.length, 0);
});

test("embed styles", () => {
	assert.equal(buildEmbed("a/b.jpg", wikilink400), "![[a/b.jpg|400]]");
	assert.equal(
		buildEmbed("a/b.jpg", { embedStyle: "markdown", embedWidth: 0 } as unknown as CollectionCameraSettings),
		"![b.jpg](a/b.jpg)",
	);
	assert.equal(
		buildEmbed("a/b.jpg", { embedStyle: "wikilink", embedWidth: 0 } as unknown as CollectionCameraSettings),
		"![[a/b.jpg]]",
	);
});
