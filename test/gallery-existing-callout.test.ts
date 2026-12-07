import { test } from "node:test";
import { strict as assert } from "node:assert";
import {
	applyGalleryPlan,
	CALLOUT_TYPE,
	findGalleryCalloutInDocument,
	planGalleryInsertion,
} from "../src/gallery-plan";

/**
 * The shape a user's note template ships: a gallery callout already in the middle
 * of the note, under a heading of its own, empty, followed by a horizontal rule.
 *
 * 0.8.0 looked for the configured `## Галерея` heading first, did not find it, and
 * appended a whole new section at the end — so the note grew a second gallery and
 * the photo landed far away from the template's cp callout.
 */
const TEMPLATE = [
	"# Tekken 3",
	"",
	"## 📸 Фотография моей копии",
	"",
	"> [!cc-gallery]",
	"",
	"---",
	"",
	"## Заметки",
	"",
	"Текст после галереи.",
];

const EMBED = "![[Camera Captures/PlayStation 1/текен 3 №1.jpg|400]]";

/** how many gallery callouts the note has, counted by their header line */
function calloutCount(text: string): number {
	return text.split("\n").filter((line) => /^\s*>\s*\[!cc-gallery\]/i.test(line)).length;
}

test("the callout header constant is what the selector looks for", () => {
	assert.equal(CALLOUT_TYPE, "cc-gallery");
});

test("a photo goes into the empty callout in the middle of the note", () => {
	const { plan, mode } = planGalleryInsertion(TEMPLATE, "## Галерея", [EMBED]);
	assert.equal(mode, "callout");

	const out = applyGalleryPlan(TEMPLATE, plan).join("\n");

	assert.ok(out.includes("> " + EMBED), "the embed lands inside the callout");
	assert.equal(calloutCount(out), 1, "no second gallery callout is created");
	assert.equal(out.includes("## Галерея"), false, "no heading is appended at the bottom");
	assert.equal(out.trimEnd().endsWith("Текст после галереи."), true, "the rest of the note is untouched");
});

test("the embed sits directly under the callout header", () => {
	const { plan } = planGalleryInsertion(TEMPLATE, "## Галерея", [EMBED]);
	const lines = applyGalleryPlan(TEMPLATE, plan);
	const header = lines.findIndex((line) => /^\s*>\s*\[!cc-gallery\]/i.test(line));

	assert.equal(lines[header + 1], "> " + EMBED, "no blank line or gap between header and first photo");
});

test("a second photo is separated by a bare quote, not glued to the first", () => {
	const first = planGalleryInsertion(TEMPLATE, "## Галерея", [EMBED]);
	const once = applyGalleryPlan(TEMPLATE, first.plan);

	const secondEmbed = "![[Camera Captures/PlayStation 1/текен 3 №2.jpg|400]]";
	const second = planGalleryInsertion(once, "## Галерея", [secondEmbed]);
	const twice = applyGalleryPlan(once, second.plan).join("\n");

	assert.equal(second.mode, "callout");
	assert.equal(calloutCount(twice), 1);
	assert.ok(twice.includes("> " + EMBED));
	assert.ok(twice.includes("> " + secondEmbed));
	// the separator between the two embeds is what makes the grid put them in
	// separate paragraphs
	assert.ok(/>\s*\n>\s*!\[\[/.test(twice), "the two embeds are in separate quoted paragraphs");
});

test("a callout under a completely different heading still wins", () => {
	const lines = ["# Note", "", "> [!cc-gallery]", "", "tail"];

	const { plan, mode } = planGalleryInsertion(lines, "## Gallery", [EMBED]);
	assert.equal(mode, "callout");

	const out = applyGalleryPlan(lines, plan).join("\n");
	assert.ok(out.includes("> " + EMBED));
	assert.equal(out.includes("## Gallery"), false);
});

test("a callout already holding photos receives the next one", () => {
	const lines = ["## Fotos", "", "> [!cc-gallery]", "> ![[old.jpg|400]]", "", "end"];

	const { plan, mode } = planGalleryInsertion(lines, "## Galerie", [EMBED]);
	assert.equal(mode, "callout");

	const out = applyGalleryPlan(lines, plan).join("\n");
	assert.ok(out.includes("> ![[old.jpg|400]]"), "the existing photo is kept");
	assert.ok(out.includes("> " + EMBED));
	assert.equal(calloutCount(out), 1);
});

test("the first callout wins when a note has two", () => {
	const lines = ["# A", "", "> [!cc-gallery]", "", "middle", "", "> [!cc-gallery]", ""];
	const { plan } = planGalleryInsertion(lines, "## Галерея", [EMBED]);
	const out = applyGalleryPlan(lines, plan).join("\n");

	const firstAt = out.indexOf("> [!cc-gallery]");
	const embedAt = out.indexOf("> " + EMBED);
	const secondAt = out.indexOf("> [!cc-gallery]", firstAt + 1);

	assert.ok(embedAt > firstAt && embedAt < secondAt, "the photo goes into the first callout");
});

test("with no callout anywhere the section is created as before", () => {
	const lines = ["# Note", "", "Some text."];
	const { plan, mode } = planGalleryInsertion(lines, "## Галерея", [EMBED]);

	assert.equal(mode, "created");
	const out = applyGalleryPlan(lines, plan).join("\n");
	assert.ok(out.includes("## Галерея"));
	assert.equal(calloutCount(out), 1);
	assert.ok(out.includes("> " + EMBED));
});

test("a heading without a callout puts the callout into that section, not at the end", () => {
	const lines = ["## Галерея", "", "старое содержимое", "", "## Дальше", "", "хвост"];
	const { plan, mode } = planGalleryInsertion(lines, "## Галерея", [EMBED]);

	assert.equal(mode, "section");
	const out = applyGalleryPlan(lines, plan).join("\n");
	assert.equal(calloutCount(out), 1);
	assert.equal(out.includes("## Галерея"), true);
	assert.equal(out.split("## Галерея").length, 2, "no duplicate heading");
});

test("the document-wide search finds an empty callout and ignores prose", () => {
	assert.deepEqual(findGalleryCalloutInDocument(["> [!cc-gallery]"]), { start: 0, end: 0 });
	assert.equal(findGalleryCalloutInDocument(["текст", "> цитата"]), null);
	assert.equal(findGalleryCalloutInDocument([]), null);
});

test("the callout header is recognised in any case and with indentation", () => {
	const lines = ["   > [!CC-Gallery]", "> ![[a.jpg]]"];
	const block = findGalleryCalloutInDocument(lines);
	assert.deepEqual(block, { start: 0, end: 1 });
});
