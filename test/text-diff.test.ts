import { test } from "node:test";
import { strict as assert } from "node:assert";
import { applyDiffRange, diffRange, offsetToPos } from "../src/text-diff";

/** applies a diff and returns the resulting text */
const applyTo = (before: string, after: string): string =>
	applyDiffRange(before.split("\n"), diffRange(before, after)).join("\n");

test("an unchanged text produces an empty replacement", () => {
	const text = "hello\nworld";
	const range = diffRange(text, text);
	assert.equal(range.text, "");
	assert.deepEqual(range.from, range.to);
});

test("appending at the end is a pure insert", () => {
	const before = "line one";
	const after = "line one\nline two";
	const range = diffRange(before, after);
	assert.deepEqual(range.from, range.to, "an insert has an empty span");
	assert.equal(applyTo(before, after), after);
});

test("a change in the middle is narrowed to the differing part", () => {
	const before = "aaa BBB ccc";
	const after = "aaa XXX ccc";
	const range = diffRange(before, after);
	assert.equal(range.text, "XXX");
	assert.deepEqual(range.from, { line: 0, ch: 4 });
	assert.deepEqual(range.to, { line: 0, ch: 7 });
	assert.equal(applyTo(before, after), after);
});

test("a deletion produces an empty replacement over the removed span", () => {
	const before = "keep\nremove me\nkeep";
	const after = "keep\n\nkeep";
	const range = diffRange(before, after);
	assert.equal(range.text, "");
	assert.deepEqual(range.from, { line: 1, ch: 0 });
	assert.deepEqual(range.to, { line: 1, ch: 9 });
	assert.equal(applyTo(before, after), after);
});

/**
 * The exact shape of the diff is not part of the contract: several ranges can
 * describe the same edit, and which one comes out depends on where the common
 * prefix and suffix happen to end. What must hold is that applying the range
 * reproduces the target exactly, and that the range stays small.
 */
test("inserting a quoted line under a callout header", () => {
	const before = ["## Gallery", "", "> [!cc-gallery]", "", "---"].join("\n");
	const after = ["## Gallery", "", "> [!cc-gallery]", "> ![[a.jpg]]", "", "---"].join("\n");

	const range = diffRange(before, after);
	assert.equal(applyTo(before, after), after, "round trip is the real invariant");
	assert.deepEqual(range.from, range.to, "a pure insert has an empty span");
	assert.ok(range.text.includes("> ![[a.jpg]]"), "the replacement carries the new line");
	assert.ok(range.text.length <= after.length - before.length + 2, "the range stays minimal");
});

test("applying the range reproduces the target for a range of shapes", () => {
	const cases: Array<[string, string]> = [
		["a", "ab"],
		["ab", "a"],
		["one\ntwo", "one\ninserted\ntwo"],
		["", "new"],
		["text", ""],
		["A\nB\nC", "A\nB2\nC3"],
		["## 📸 Фотография", "## 📸 Фотография\n\n> [!cc-gallery]"],
		[
			"## Gallery\n\n> [!cc-gallery]\n\n---\n\n## Next",
			"## Gallery\n\n> [!cc-gallery]\n> ![[a.jpg]]\n>\n> ![[b.jpg]]\n\n---\n\n## Next",
		],
	];
	for (const [before, after] of cases) {
		assert.equal(applyTo(before, after), after, `round trip for ${JSON.stringify(before)}`);
	}
});

test("the replacement never covers more than the differing region", () => {
	// long shared head and tail, one small change in the middle
	const head = "x".repeat(500);
	const tail = "y".repeat(500);
	const before = `${head}OLD${tail}`;
	const after = `${head}NEW${tail}`;
	const range = diffRange(before, after);

	assert.equal(range.text, "NEW");
	assert.equal(range.text.length, 3, "only the differing part is replaced");
	assert.equal(applyTo(before, after), after);
});

test("an emoji is never split in half", () => {
	const heading = "## 📸 Фотография моей копии";
	const before = `${heading}\n\n> [!cc-gallery]`;
	const after = `${heading}\n\n> [!cc-gallery]\n> ![[a.jpg]]`;
	const range = diffRange(before, after);

	const startOffset =
		before.split("\n").slice(0, range.from.line).join("\n").length +
		(range.from.line > 0 ? 1 : 0) +
		range.from.ch;
	const code = before.charCodeAt(startOffset);
	assert.ok(!(code >= 0xdc00 && code <= 0xdfff), "range must not start on a low surrogate");
	assert.equal(applyTo(before, after), after, "the heading stays intact after the edit");
});

test("offsetToPos counts lines and columns", () => {
	assert.deepEqual(offsetToPos("abc", 0), { line: 0, ch: 0 });
	assert.deepEqual(offsetToPos("abc", 3), { line: 0, ch: 3 });
	assert.deepEqual(offsetToPos("ab\ncd", 4), { line: 1, ch: 1 });
	assert.deepEqual(offsetToPos("ab\n", 3), { line: 1, ch: 0 });
	assert.deepEqual(offsetToPos("ab", 99), { line: 0, ch: 2 }, "clamped to the text length");
});

test("the real note shape round trips and gains the photo", () => {
	const before = [
		"---",
		"платформа: PlayStation 1",
		"---",
		"",
		"# 💿 Tekken 3",
		"",
		"```camera-actions",
		"```",
		"",
		"## 📸 Фотография моей копии",
		"",
		"> [!cc-gallery]",
		"",
		"---",
		"",
		"## 📝 Заметки по изданию",
		"* текст",
	].join("\n");

	const embed = "![[Camera Captures/PlayStation 1/текен 3 (2026-12-06 23-56-23) №13.jpg|400]]";
	const after = before.replace("> [!cc-gallery]", `> [!cc-gallery]\n> ${embed}`);

	const range = diffRange(before, after);

	assert.equal(applyTo(before, after), after, "the note round trips exactly");
	assert.deepEqual(range.from, range.to, "insertion is a pure insert, nothing is deleted");

	// the apply result must actually contain the photo inside the callout
	const result = applyTo(before, after).split("\n");
	const header = result.findIndex((line) => line.trim() === "> [!cc-gallery]");
	assert.notEqual(header, -1, "callout header still present");
	assert.equal(result[header + 1], `> ${embed}`, "photo sits directly under the header");
	assert.ok(result.includes("## 📝 Заметки по изданию"), "the rest of the note is untouched");
	assert.ok(result.includes("платформа: PlayStation 1"), "frontmatter is untouched");
});

test("the apply result keeps every unrelated line identical", () => {
	const before = ["a", "b", "c", "d", "e"].join("\n");
	const after = ["a", "b", "INSERTED", "c", "d", "e"].join("\n");
	const result = applyTo(before, after).split("\n");

	assert.equal(result[0], "a");
	assert.equal(result[1], "b");
	assert.equal(result[2], "INSERTED");
	assert.equal(result.slice(3).join("\n"), "c\nd\ne");
});
