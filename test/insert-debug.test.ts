import { test } from "node:test";
import { strict as assert } from "node:assert";
import {
	buildDebugReport,
	codeBlock,
	createTrace,
	DebugInput,
	fenceFor,
	headingsOf,
	tailOf,
} from "../src/insert-debug";

const BASE: DebugInput = {
	version: "0.6.3",
	at: "2026-12-07T09:00:00.000Z",
	outcome: "not inserted",
	shot: {
		finalPath: "Camera Captures/PlayStation 1/текен 3 (2026-12-07 09-00-00) №16.jpg",
		rawPath: "_raw/текен 3 (2026-12-07 09-00-00) №16.png",
		noteTitle: "текен 3",
		folder: "Camera Captures/PlayStation 1",
	},
	embed: "![[Camera Captures/PlayStation 1/текен 3 (2026-12-07 09-00-00) №16.jpg|400]]",
	headingStored: "auto",
	headingResolved: "## Галерея",
	lang: "ru",
	plan: null,
	before: "",
	after: "",
	expected: null,
	entries: [],
};

test("the trace keeps the order and stringifies values", () => {
	const trace = createTrace();
	trace.add("first", 42 as unknown as string);
	trace.add("second");
	assert.deepEqual(
		trace.entries.map((entry) => [entry.step, entry.value]),
		[
			["first", "42"],
			["second", ""],
		],
	);
});

test("the tail keeps only the last lines but never cuts a short text", () => {
	assert.equal(tailOf("a\nb\nc", 2), "b\nc");
	assert.equal(tailOf("a\nb\nc", 10), "a\nb\nc");
	assert.equal(tailOf("", 5), "");
});

test("only real headings are reported", () => {
	const note = ["---", "tags: [#retro]", "# Заголовок", "## 📸 Фотография моей копии", "#хэштег", "> ## цитата"].join(
		"\n",
	);
	assert.deepEqual(headingsOf(note), ["# Заголовок", "## 📸 Фотография моей копии"]);
});

test("a fence grows past the longest run inside the text", () => {
	assert.equal(fenceFor("plain"), "```");
	assert.equal(fenceFor("a ``` b"), "````");
	assert.equal(fenceFor("````\ncode\n````"), "`````");
});

test("a note containing a code block cannot break out of the dump", () => {
	const text = "```js\nconst a = 1;\n```";
	const block = codeBlock(text);
	const fence = fenceFor(text);
	assert.ok(block.startsWith(fence + "\n"), "opens with the longer fence");
	assert.ok(block.endsWith("\n" + fence), "closes with the same fence");
	assert.ok(block.includes(text), "the content survives verbatim");
});

test("the report names the outcome, the heading and the paths", () => {
	const report = buildDebugReport({
		...BASE,
		before: "## 📸 Фотография моей копии\n\nтекст",
		after: "## 📸 Фотография моей копии\n\nтекст",
	});

	assert.ok(report.includes("- outcome: not inserted"));
	assert.ok(report.includes("- plugin version: 0.6.3"));
	assert.ok(report.includes("- resolved for this attempt: `## Галерея`"));
	assert.ok(report.includes(BASE.shot.finalPath), "the photo path is there");
	assert.ok(report.includes(BASE.embed), "the embed that had to appear is there");
	assert.ok(report.includes("## 📸 Фотография моей копии"), "the real heading of the note is listed");
	assert.ok(report.includes("No plan was produced"), "a missing plan is stated, not silent");
});

test("the report shows the plan, the trace and the three text lengths", () => {
	const trace = createTrace();
	trace.add("view chosen", "текен 3.md — matched the preferred path");
	trace.add("vault write", "multiline\nsecond line");

	const report = buildDebugReport({
		...BASE,
		plan: { mode: "created", line: 12, ch: 4, text: "\n\n## Галерея\n\n> [!cc-gallery]" },
		before: "one\ntwo",
		after: "one\ntwo\nthree",
		expected: "one\ntwo\nthree\nfour",
		entries: trace.entries,
	});

	assert.ok(report.includes("- mode: `created`"));
	assert.ok(report.includes("- position: line 12, ch 4"));
	assert.ok(report.includes("> [!cc-gallery]"), "the inserted text is dumped");
	assert.ok(report.includes("**view chosen**: текен 3.md — matched the preferred path"));
	assert.ok(report.includes("**vault write**"), "a multiline value becomes a block");
	assert.ok(report.includes("- before: 7 chars"));
	assert.ok(report.includes("- after: 13 chars"));
	assert.ok(report.includes("- the plugin wanted: 18 chars"));
	assert.ok(report.includes("## Note tail the plugin wanted") || report.includes("Note tail the plugin wanted"));
});

test("an entirely empty attempt still renders a usable note", () => {
	const report = buildDebugReport({ ...BASE, before: "", after: "", expected: null });
	assert.ok(report.startsWith("# Camera 360Link — last insertion attempt"));
	assert.ok(report.includes("(no headings in the note)"));
	assert.ok(report.includes("(nothing was recorded)"));
	assert.ok(!report.includes("## Note tail the plugin wanted"), "no wanted text, no empty section");
});
