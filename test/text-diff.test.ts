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
	assert.equal(range.text, "\nline two");
	assert.deepEqual(range.from, range.to, "an insert has an empty span");
	assert.deepEqual(range.from, { line: 0, ch: 8 });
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

test("inserting a quoted line under a callout header", () => {
	const before = ["## Gallery", "", "> [!cc-gallery]", "", "---"].join("\n");
	const after = ["## Gallery", "", "> [!cc-gallery]", "> ![[a.jpg]]", "", "---"].join("\n");
	const range = diffRange(before, after);
	assert.equal(range.text, "\n> ![[a.jpg]]");
	assert.deepEqual(range.from, { line: 2, ch: 15 });
	assert.deepEqual(range.from, range.to);
	assert.equal(applyTo(before, after), after);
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
	assert.equal(range.text, "\n> ![[a.jpg]]");
	assert.equal(applyTo(before, after), after);
});

test("offsetToPos counts lines and columns", () => {
	assert.deepEqual(offsetToPos("abc", 0), { line: 0, ch: 0 });
	assert.deepEqual(offsetToPos("abc", 3), { line: 0, ch: 3 });
	assert.deepEqual(offsetToPos("ab\ncd", 4), { line: 1, ch: 1 });
	assert.deepEqual(offsetToPos("ab\n", 3), { line: 1, ch: 0 });
	assert.deepEqual(offsetToPos("ab", 99), { line: 0, ch: 2 }, "clamped to the text length");
});

test("the real note shape round trips", () => {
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

	const after = before.replace(
		"> [!cc-gallery]",
		"> [!cc-gallery]\n> ![[Camera Captures/PlayStation 1/текен 3 (2026-12-06 23-56-23) №13.jpg|400]]",
	);

	assert.equal(applyTo(before, after), after);
	const range = diffRange(before, after);
	assert.equal(range.from.line, 11, "the insert lands on the callout header line");
	assert.deepEqual(range.from, range.to);
});
