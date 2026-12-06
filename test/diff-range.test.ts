import { test } from "node:test";
import { strict as assert } from "node:assert";
import { diffRange, offsetToPos } from "../src/target";

test("an unchanged text produces an empty replacement", () => {
	const text = "hello\nworld";
	const range = diffRange(text, text);
	assert.equal(range.text, "");
	assert.deepEqual(range.from, range.to);
});

test("appending at the end replaces nothing", () => {
	const before = "line one";
	const after = "line one\nline two";
	const range = diffRange(before, after);
	assert.equal(range.text, "\nline two");
	assert.deepEqual(range.from, { line: 0, ch: 8 });
	assert.deepEqual(range.to, { line: 0, ch: 8 }, "an insert has an empty range");
});

test("a change in the middle is narrowed to the differing part", () => {
	const before = "aaa BBB ccc";
	const after = "aaa XXX ccc";
	const range = diffRange(before, after);
	assert.equal(range.text, "XXX");
	assert.deepEqual(range.from, { line: 0, ch: 4 });
	assert.deepEqual(range.to, { line: 0, ch: 7 });
});

test("a deletion produces an empty replacement over the removed span", () => {
	const before = "keep\nremove me\nkeep";
	const after = "keep\n\nkeep";
	const range = diffRange(before, after);
	assert.equal(range.text, "");
	assert.deepEqual(range.from, { line: 1, ch: 0 });
	assert.deepEqual(range.to, { line: 1, ch: 9 });
});

test("inserting a quoted line under a callout header", () => {
	const before = ["## Gallery", "", "> [!cc-gallery]", "", "---"].join("\n");
	const after = ["## Gallery", "", "> [!cc-gallery]", "> ![[a.jpg]]", "", "---"].join("\n");
	const range = diffRange(before, after);
	assert.equal(range.text, "\n> ![[a.jpg]]");
	assert.deepEqual(range.from, { line: 2, ch: 15 });
	assert.deepEqual(range.to, { line: 2, ch: 15 });
});

test("applying the range to the original text reproduces the target", () => {
	const cases: Array<[string, string]> = [
		["a", "ab"],
		["ab", "a"],
		["one\ntwo", "one\ninserted\ntwo"],
		["", "new"],
		["text", ""],
		["## 📸 Фотография", "## 📸 Фотография\n\n> [!cc-gallery]"],
	];
	for (const [before, after] of cases) {
		const range = diffRange(before, after);
		const lines = before.split("\n");
		// emulate CodeMirror replaceRange on a line array
		const fromLine = Math.min(range.from.line, lines.length - 1);
		const toLine = Math.min(range.to.line, lines.length - 1);
		const result =
			lines.slice(0, fromLine).join("\n") +
			(fromLine > 0 ? "\n" : "") +
			lines[fromLine].slice(0, range.from.ch) +
			range.text +
			lines[toLine].slice(range.to.ch) +
			(toLine < lines.length - 1 ? "\n" + lines.slice(toLine + 1).join("\n") : "");
		assert.equal(result, after, `round trip for ${JSON.stringify(before)}`);
	}
});

test("an emoji in the heading is never split in half", () => {
	const heading = "## 📸 Фотография моей копии";
	const before = `${heading}\n\n> [!cc-gallery]`;
	const after = `${heading}\n\n> [!cc-gallery]\n> ![[a.jpg]]`;
	const range = diffRange(before, after);

	// the replaced span must not begin or end inside a surrogate pair
	const startOffset =
		before.split("\n").slice(0, range.from.line).join("\n").length +
		(range.from.line > 0 ? 1 : 0) +
		range.from.ch;
	const code = before.charCodeAt(startOffset);
	assert.ok(!(code >= 0xdc00 && code <= 0xdfff), "range must not start on a low surrogate");
	assert.equal(range.text, "\n> ![[a.jpg]]");
});

test("offsetToPos counts lines and columns", () => {
	assert.deepEqual(offsetToPos("abc", 0), { line: 0, ch: 0 });
	assert.deepEqual(offsetToPos("abc", 3), { line: 0, ch: 3 });
	assert.deepEqual(offsetToPos("ab\ncd", 4), { line: 1, ch: 1 });
	assert.deepEqual(offsetToPos("ab\n", 3), { line: 1, ch: 0 });
	assert.deepEqual(offsetToPos("ab", 99), { line: 0, ch: 2 }, "clamped to the text length");
});

test("two separate changes degrade to one wider replacement but still round trip", () => {
	const before = "A\nB\nC";
	const after = "A\nB2\nC3";
	const range = diffRange(before, after);
	assert.equal(before.slice(0, 0) + range.text.length > 0, true);
	// the important property: applying it yields exactly the target
	const lines = before.split("\n");
	const result =
		lines.slice(0, range.from.line).join("\n") +
		(range.from.line > 0 ? "\n" : "") +
		lines[range.from.line].slice(0, range.from.ch) +
		range.text +
		lines[range.to.line].slice(range.to.ch);
	assert.equal(result, after);
});
