import { test } from "node:test";
import { strict as assert } from "node:assert";
import {
	applyGalleryPlan,
	CALLOUT_TYPE,
	calloutLines,
	findGalleryCallout,
	planAppendToCallout,
	planGalleryInsertion,
	QUOTE_GAP,
	quoteLine,
} from "../src/gallery-plan";
import { findSection } from "../src/insert-plan";

const HEADING = "## Gallery";
const EMBEDS = [
	"![[Camera Captures/Note №1.jpg|400]]",
	"![[Camera Captures/Note №2.jpg|400]]",
];

function insertInto(source: string, embeds: string[] = EMBEDS): { text: string; mode: string } {
	const lines = source.split("\n");
	const { plan, mode } = planGalleryInsertion(lines, HEADING, embeds);
	return { text: applyGalleryPlan(lines, plan).join("\n"), mode };
}

test("an existing callout receives new embeds as quoted lines", () => {
	const source = [
		"# Note",
		"",
		"## Gallery",
		"",
		"> [!cc-gallery]",
		"> ![[old.jpg|400]]",
		"",
		"## Next",
	].join("\n");

	const { text, mode } = insertInto(source);
	assert.equal(mode, "callout");

	const lines = text.split("\n");
	assert.equal(lines[2], "## Gallery", "heading untouched");
	assert.equal(lines[4], "> [!cc-gallery]", "callout header stays first");
	assert.equal(lines[5], "> ![[old.jpg|400]]", "existing photo kept");
	assert.equal(lines[6], QUOTE_GAP, "paragraph separator before the new photo");
	assert.equal(lines[7], quoteLine(EMBEDS[0]), "new photo inside the callout");
	assert.equal(lines[8], QUOTE_GAP);
	assert.equal(lines[9], quoteLine(EMBEDS[1]));
	assert.equal(lines[10], "", "blank line before the next heading");
	assert.equal(lines[11], "## Next", "next section untouched");
});

test("every photo inside the callout sits in its own paragraph", () => {
	const source = ["## Gallery", "", "> [!cc-gallery]", ""].join("\n");
	const { text, mode } = insertInto(source);
	assert.equal(mode, "callout");
	const lines = text.split("\n");

	// Obsidian joins consecutive ">" lines into one paragraph, so the embeds must
	// be separated by a bare ">" to form a real grid
	const first = lines.indexOf(quoteLine(EMBEDS[0]));
	const gap = lines.indexOf(QUOTE_GAP);
	const second = lines.indexOf(quoteLine(EMBEDS[1]));
	assert.ok(first > 0 && gap > first && second > gap, "gap sits between the two photos");
});

test("an empty callout does not start with a separator", () => {
	const source = ["## Gallery", "", "> [!cc-gallery]", "", "## Next"].join("\n");
	const { text } = insertInto(source);
	const lines = text.split("\n");
	assert.equal(lines[2], "> [!cc-gallery]");
	assert.equal(lines[3], quoteLine(EMBEDS[0]), "first photo directly under the header");
	assert.notEqual(lines[3], QUOTE_GAP);
});

test("a callout that already ends with a gap does not gain a second one", () => {
	const source = ["## Gallery", "", "> [!cc-gallery]", "> ![[old.jpg]]", QUOTE_GAP, ""].join("\n");
	const lines = source.split("\n");
	const section = findSection(lines, HEADING);
	assert.ok(section);
	const callout = findGalleryCallout(lines, section!);
	assert.ok(callout);
	const plan = planAppendToCallout(lines, callout!, [EMBEDS[0]]);
	// no leading gap, because the callout already ends with one
	assert.equal(plan.text, "\n" + quoteLine(EMBEDS[0]));
});

test("a heading without a callout gains one, separated by a blank line", () => {
	const source = ["# Note", "", "## Gallery", "", "## After"].join("\n");
	const { text, mode } = insertInto(source);
	assert.equal(mode, "section");
	const lines = text.split("\n");
	assert.equal(lines[2], "## Gallery");
	assert.equal(lines[3], "", "blank line between heading and callout");
	assert.equal(lines[4], "> [!cc-gallery]");
	assert.equal(lines[5], quoteLine(EMBEDS[0]));
	assert.equal(lines[6], QUOTE_GAP);
	assert.equal(lines[7], quoteLine(EMBEDS[1]));
	assert.equal(lines[8], "", "blank line before the next heading");
	assert.equal(lines[9], "## After", "following section untouched");
});

test("an empty gallery section gets a callout with the same spacing", () => {
	const source = ["## Gallery", "", "## After"].join("\n");
	const { text, mode } = insertInto(source);
	assert.equal(mode, "section");
	const lines = text.split("\n");
	assert.equal(lines[0], "## Gallery");
	assert.equal(lines[1], "");
	assert.equal(lines[2], "> [!cc-gallery]");
	assert.equal(lines[3], quoteLine(EMBEDS[0]));
	assert.equal(lines[6], "", "blank line before the next heading");
	assert.equal(lines[7], "## After");
});

test("without a heading the whole section is created at the end", () => {
	const source = ["# Note", "", "Some text."].join("\n");
	const { text, mode } = insertInto(source);
	assert.equal(mode, "created");
	assert.ok(text.startsWith("# Note\n\nSome text."), "existing content untouched");
	const lines = text.split("\n");
	const headingIndex = lines.findIndex((line) => line === HEADING);
	assert.notEqual(headingIndex, -1, "heading was added");
	assert.equal(lines[headingIndex + 1], "", "blank line after the created heading");
	assert.equal(lines[headingIndex + 2], "> [!cc-gallery]");
	assert.equal(lines[headingIndex + 3], quoteLine(EMBEDS[0]));
});

test("an empty note gains the section without leading blank lines", () => {
	const { text, mode } = insertInto("");
	assert.equal(mode, "created");
	assert.ok(text.startsWith(HEADING), "no leading blank line");
	assert.ok(text.includes("> [!cc-gallery]"));
});

test("heading matching ignores emoji and case", () => {
	const source = ["## 📷 GALLERY", "", "> [!cc-gallery]", ""].join("\n");
	const lines = source.split("\n");
	const section = findSection(lines, "## Gallery");
	assert.ok(section, "emoji heading is found");
	const callout = findGalleryCallout(lines, section!);
	assert.ok(callout, "callout inside is found");
});

test("callout detection stops at the first non-quoted line", () => {
	const source = ["## Gallery", "", "> [!cc-gallery]", "> ![[a.jpg]]", "plain text", "> not part"].join("\n");
	const lines = source.split("\n");
	const section = findSection(lines, HEADING);
	assert.ok(section);
	const callout = findGalleryCallout(lines, section!);
	assert.ok(callout);
	assert.equal(callout!.start, 2);
	assert.equal(callout!.end, 3, "the block ends before the plain text line");
});

test("a foreign callout in the section is not mistaken for the gallery", () => {
	const source = ["## Gallery", "", "> [!note]", "> hello", ""].join("\n");
	const lines = source.split("\n");
	const section = findSection(lines, HEADING);
	assert.ok(section);
	assert.equal(findGalleryCallout(lines, section!), null);
});

test("no embeds means no change", () => {
	const source = ["## Gallery", "", "> [!cc-gallery]", ""].join("\n");
	const { text } = insertInto(source, []);
	assert.ok(text.includes("> [!cc-gallery]"));
	assert.equal(text.split("\n").filter((line) => line.startsWith("> ![[")).length, 0);
});

test("repeated insertions do not accumulate blank lines", () => {
	const first = insertInto(["# Note", "", "## Gallery", "", "## After"].join("\n")).text;
	const second = insertInto(first).text;
	const third = insertInto(second).text;

	assert.equal(third.split("\n").filter((line) => line === "> [!cc-gallery]").length, 1);
	assert.ok(!/\n\n\n/.test(third), "no triple newlines anywhere");

	const lines = third.split("\n");
	assert.equal(lines[2], "## Gallery");
	assert.equal(lines[3], "");
	assert.equal(lines[4], "> [!cc-gallery]");
});

test("repeated insertions do not double the paragraph separators", () => {
	const once = insertInto(["## Gallery", ""].join("\n")).text;
	const twice = insertInto(once).text;
	// two separators for two photos, and no run of ">" lines
	assert.equal(twice.split("\n").filter((line) => line === QUOTE_GAP).length, 2);
	assert.ok(!new RegExp("^" + QUOTE_GAP + "\\n" + QUOTE_GAP, "m").test(twice), "no doubled gap");
});

test("calloutLines puts a gap only between photos", () => {
	const block = calloutLines(EMBEDS);
	assert.equal(block[0], quoteLine("[!" + CALLOUT_TYPE + "]"));
	assert.equal(block[1], quoteLine(EMBEDS[0]));
	assert.equal(block[2], QUOTE_GAP);
	assert.equal(block[3], quoteLine(EMBEDS[1]));
});
