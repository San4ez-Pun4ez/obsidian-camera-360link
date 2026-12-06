import { test } from "node:test";
import { strict as assert } from "node:assert";
import { applyPlan, buildEmbed, findSection, normalizeHeading, planInsertion } from "../src/insert-plan";
import type { CollectionCameraSettings } from "../src/settings";
import type { Shot } from "../src/types";

const HEADING = "Фотография моей копии";

const BLOCK = [
	"![[Фото коллекции/Nintendo 64/Mario Golf 64 (2026-07-11 15-30-05) - коробка спереди.jpg|400]]",
	"![[Фото коллекции/Nintendo 64/Mario Golf 64 (2026-07-11 15-31-12) - картридж.jpg|400]]",
].join("\n");

const wikilink400 = { embedStyle: "wikilink", embedWidth: 400 } as unknown as CollectionCameraSettings;

function insertInto(source: string): string {
	const lines = source.split("\n");
	const section = findSection(lines, HEADING);
	if (!section) throw new Error("section must be found");
	const plan = planInsertion(lines, section, BLOCK);
	return applyPlan(lines, plan).join("\n");
}

/** the block must have exactly one blank line on both sides */
function assertSpaced(result: string): void {
	const lines = result.split("\n");
	const first = lines.findIndex((l) => l.startsWith("![[Фото коллекции"));
	assert.notEqual(first, -1, "block must be present");
	assert.equal(lines[first - 1].trim(), "", "blank line before the block");
	assert.equal(lines[first + 2].trim(), "", "blank line after the block");
}

test("heading comparison ignores emoji, case and punctuation", () => {
	assert.equal(normalizeHeading("## 📸 Фотография моей копии"), normalizeHeading("## фотография моей копии"));
	assert.equal(normalizeHeading("### 📸 ФОТОГРАФИЯ   моей копии!"), normalizeHeading(HEADING));
});

/**
 * Verbatim shape of a real note: no blank line after the heading, bare
 * filenames as embeds, and `---` immediately after the last photo.
 */
test("real note without blank lines, --- right after the photos", () => {
	const source = [
		"## 📸 Фотография моей копии",
		"![[IMG_20260614_163349.jpg]]",
		"![[IMG_20260614_165330.jpg]]",
		"---",
		"## 📝 Заметки по изданию",
		"* **Код картриджа:** NUS-NMGJ-JPN",
	].join("\n");

	const result = insertInto(source);
	const lines = result.split("\n");

	assert.equal(lines[0], "## 📸 Фотография моей копии");
	assert.equal(lines[1], "![[IMG_20260614_163349.jpg]]", "existing photo kept in place");
	assert.equal(lines[2], "![[IMG_20260614_165330.jpg]]", "existing photo kept in place");
	assert.equal(lines[3], "", "blank line separates old and new photos");
	assert.ok(lines[4].includes("коробка спереди"));
	assert.ok(lines[5].includes("картридж"));
	assert.equal(lines[6], "", "blank line before the rule");
	assert.equal(lines[7], "---", "rule not swallowed");
	assert.equal(lines[8], "## 📝 Заметки по изданию", "next section untouched");
	assert.ok(result.includes("* **Код картриджа:** NUS-NMGJ-JPN"));
});

test("real note with frontmatter above the heading", () => {
	const source = [
		"---",
		"tags:",
		"  - my-collection/games",
		"платформа: Nintendo 64",
		"регион: NTSC-J (Япония)",
		"---",
		"",
		"# 💿 Mario Golf 64 (マリオゴルフ64)",
		"",
		"## 📸 Фотография моей копии",
		"![[IMG_20260614_163349.jpg]]",
		"![[IMG_20260614_165330.jpg]]",
		"---",
		"## 📝 Заметки по изданию",
		"",
	].join("\n");

	const result = insertInto(source);
	assertSpaced(result);
	assert.ok(result.startsWith("---\ntags:"), "frontmatter untouched");
});

test("content, blank line and * * * separator", () => {
	const source = [
		"# Заголовок",
		"",
		"## 📸 Фотография моей копии",
		"",
		"старое фото",
		"",
		"* * *",
		"",
		"## 📝 Заметки по изданию",
		"",
	].join("\n");
	const result = insertInto(source);
	assertSpaced(result);
	assert.ok(result.includes("* * *"), "separator kept");
	assert.ok(result.indexOf("|400]]") < result.indexOf("* * *"), "block before separator");
});

test("no blank line before the rule", () => {
	const source = ["# Заголовок", "", "## 📸 Фотография моей копии", "", "старое фото", "* * *", ""].join("\n");
	const result = insertInto(source);
	assertSpaced(result);
	assert.ok(result.includes("старое фото"));
});

test("empty section", () => {
	const source = ["# Заголовок", "", "## 📸 Фотография моей копии", "", "* * *", ""].join("\n");
	assertSpaced(insertInto(source));
});

test("section bounded by the next heading", () => {
	const source = ["# Заголовок", "", "## 📸 Фотография моей копии", "", "старое фото", "", "## 📝 Заметки", ""].join("\n");
	const result = insertInto(source);
	assertSpaced(result);
	assert.ok(result.includes("## 📝 Заметки"));
});

test("section at the end of the file", () => {
	const source = ["# Заголовок", "", "## 📸 Фотография моей копии", "", "старое фото"].join("\n");
	assertSpaced(insertInto(source));
});

test("subsection inside the photo section does not cut it short", () => {
	const source = ["## 📸 Фотография моей копии", "", "### Коробка", "", "старое фото", "", "* * *", ""].join("\n");
	const result = insertInto(source);
	assertSpaced(result);
	assert.ok(result.indexOf("старое фото") < result.indexOf("|400]]"), "appended after existing text");
});

test("frontmatter --- does not end a section that starts after it", () => {
	const source = ["---", "платформа: Nintendo 64", "---", "", "## 📸 Фотография моей копии", "", "* * *", ""].join("\n");
	const lines = source.split("\n");
	const section = findSection(lines, HEADING);
	if (!section) throw new Error("section must be found");
	assert.equal(lines[section.start].trim(), "## 📸 Фотография моей копии");
});

test("paths already in the note are filtered out", () => {
	const shots = [{ finalPath: "Фото коллекции/PS2/Tekken 5 (x).jpg" }] as unknown as Shot[];
	const source = "## Фотография моей копии\n\n![[Фото коллекции/PS2/Tekken 5 (x).jpg|400]]\n";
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
