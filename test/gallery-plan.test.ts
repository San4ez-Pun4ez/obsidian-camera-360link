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
const MORE = [
	"![[Camera Captures/Note №3.jpg|400]]",
	"![[Camera Captures/Note №4.jpg|400]]",
];

function insertInto(source: string, embeds: string[] = EMBEDS): { text: string; mode: string } {
	const lines = source.split("\n");
	const { plan, mode } = planGalleryInsertion(lines, HEADING, embeds);
	return { text: applyGalleryPlan(lines, plan).join("\n"), mode };
}

const gapCount = (text: string): number => text.split("\n").filter((line) => line === QUOTE_GAP).length;
const photoCount = (text: string): number => text.split("\n").filter((line) => line.startsWith("> ![[")).length;

/**
 * Two separator lines back to back. A regex would be fragile here: `/^>\n>/`
 * also matches the normal case of a separator followed by a photo, because the
 * photo line starts with ">" as well. Comparing lines one by one says exactly
 * what is meant.
 */
const hasDoubledGap = (text: string): boolean => {
	const lines = text.split("\n");
	for (let i = 0; i < lines.length - 1; i++) {
		if (lines[i].trim() === QUOTE_GAP && lines[i + 1].trim() === QUOTE_GAP) return true;
	}
	return false;
};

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
	// the trailing gap already separates the new photo, so no leading gap is added
	assert.equal(plan.text, "\n" + quoteLine(EMBEDS[0]));
});

test("appending two photos after a trailing gap adds only one separator", () => {
	const source = ["## Gallery", "", "> [!cc-gallery]", "> ![[old.jpg]]", QUOTE_GAP, ""].join("\n");
	const lines = source.split("\n");
	const section = findSection(lines, HEADING);
	assert.ok(section);
	const callout = findGalleryCallout(lines, section!);
	assert.ok(callout);
	const plan = planAppendToCallout(lines, callout!, [EMBEDS[0], EMBEDS[1]]);
	assert.equal(plan.text, "\n" + quoteLine(EMBEDS[0]) + "\n" + QUOTE_GAP + "\n" + quoteLine(EMBEDS[1]));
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
	const second = insertInto(first, MORE).text;
	const third = insertInto(second, ["![[c.jpg]]"]).text;

	assert.equal(third.split("\n").filter((line) => line === "> [!cc-gallery]").length, 1);
	assert.ok(!hasDoubledGap(third), "no doubled separator anywhere");

	const lines = third.split("\n");
	assert.equal(lines[2], "## Gallery");
	assert.equal(lines[3], "");
	assert.equal(lines[4], "> [!cc-gallery]");
});

test("each additional photo adds exactly one separator", () => {
	let text = insertInto(["## Gallery", ""].join("\n"), EMBEDS).text;
	assert.equal(photoCount(text), 2);
	assert.equal(gapCount(text), 1);

	text = insertInto(text, MORE).text;
	assert.equal(photoCount(text), 4, "four photos after the second insert");
	assert.equal(gapCount(text), 3, "one separator between each pair");
	assert.equal(hasDoubledGap(text), false, "no doubled separator");

	text = insertInto(text, ["![[e.jpg]]"]).text;
	assert.equal(photoCount(text), 5);
	assert.equal(gapCount(text), 4, "still exactly one separator between neighbours");
	assert.equal(hasDoubledGap(text), false, "no doubled separator");
});

test("the callout never contains two adjacent separator lines", () => {
	const source = ["## Gallery", "", "> [!cc-gallery]", "> ![[old.jpg]]", QUOTE_GAP].join("\n");
	const lines = source.split("\n");
	const section = findSection(lines, HEADING);
	assert.ok(section);
	const callout = findGalleryCallout(lines, section!);
	assert.ok(callout);

	const plan = planAppendToCallout(lines, callout!, EMBEDS);
	const result = applyGalleryPlan(lines, plan).join("\n");
	assert.equal(hasDoubledGap(result), false);
	assert.equal(gapCount(result), 2, "one existing gap plus one between the new photos");
});

test("calloutLines puts a gap only between photos", () => {
	const block = calloutLines(EMBEDS);
	assert.equal(block[0], quoteLine("[!" + CALLOUT_TYPE + "]"));
	assert.equal(block[1], quoteLine(EMBEDS[0]));
	assert.equal(block[2], QUOTE_GAP);
	assert.equal(block[3], quoteLine(EMBEDS[1]));
});
