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

const EMBED = "![[Camera Captures/PlayStation 1/текен 3 (2026-12-07 00-29-07) №16.jpg|400]]";

const BASE: DebugInput = {
	version: "0.6.4",
	at: "2026-12-07T09:00:00.000Z",
	outcome: "not inserted",
	persisted: false,
	shot: {
		finalPath: "Camera Captures/PlayStation 1/текен 3 (2026-12-07 00-29-07) №16.jpg",
		rawPath: "Camera Captures/_raw/PlayStation 1/текен 3 (2026-12-07 00-29-07) №16.png",
		noteTitle: "текен 3",
		folder: "Camera Captures/PlayStation 1",
	},
	embed: EMBED,
	headingStored: "auto",
	headingResolved: "## 📸 Фотография моей копии",
	lang: "ru",
	plan: null,
	before: "",
	bufferAfter: null,
	fileAfter: "",
	expected: null,
	entries: [],
};

const NOTE = [
	"## 📸 Фотография моей копии",
	"",
	"> [!cc-gallery]",
	"",
	"---",
	"",
	"## 📝 Заметки по изданию",
].join("\n");

const NOTE_WITH_PHOTO = [
	"## 📸 Фотография моей копии",
	"",
	"> [!cc-gallery]",
	"> " + EMBED,
	"",
	"---",
	"",
	"## 📝 Заметки по изданию",
].join("\n");

const BRACE = "`";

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
	assert.equal(fenceFor("plain"), BRACE.repeat(3));
	assert.equal(fenceFor("a " + BRACE.repeat(3) + " b"), BRACE.repeat(4));
	assert.equal(fenceFor(BRACE.repeat(4) + "\ncode\n" + BRACE.repeat(4)), BRACE.repeat(5));
});

test("a note containing a code block cannot break out of the dump", () => {
	const text = BRACE.repeat(3) + "js\nconst a = 1;\n" + BRACE.repeat(3);
	const block = codeBlock(text);
	const fence = fenceFor(text);
	assert.ok(block.startsWith(fence + "\n"), "opens with the longer fence");
	assert.ok(block.endsWith("\n" + fence), "closes with the same fence");
	assert.ok(block.includes(text), "the content survives verbatim");
});

test("the report names the outcome, the heading and the paths", () => {
	const report = buildDebugReport({ ...BASE, before: NOTE, fileAfter: NOTE });

	assert.ok(report.includes("- outcome: not inserted"));
	assert.ok(report.includes("- the note file contains the photo: **no**"));
	assert.ok(report.includes("- plugin version: 0.6.4"));
	assert.ok(report.includes("- resolved for this attempt: `## 📸 Фотография моей копии`"));
	assert.ok(report.includes(BASE.shot.finalPath), "the photo path is there");
	assert.ok(report.includes(EMBED), "the embed that had to appear is there");
	assert.ok(report.includes("## 📸 Фотография моей копии"), "the real heading of the note is listed");
	assert.ok(report.includes("No plan was produced"), "a missing plan is stated, not silent");
});

test("a successful attempt says the file contains the photo", () => {
	const report = buildDebugReport({
		...BASE,
		outcome: "inserted",
		persisted: true,
		before: NOTE,
		bufferAfter: NOTE_WITH_PHOTO,
		fileAfter: NOTE_WITH_PHOTO,
		expected: NOTE_WITH_PHOTO,
	});

	assert.ok(report.includes("- outcome: inserted"));
	assert.ok(report.includes("- the note file contains the photo: yes"));
	assert.ok(!report.includes("The buffer and the file disagree"), "agreement is not flagged");
	assert.ok(!report.includes("## Note tail in the editor buffer"), "no buffer section when they agree");
});

test("a buffer that changed while the file did not is called out", () => {
	const trace = createTrace();
	trace.add("editor buffer", "holds the expected text, but that is not proof the note was saved");
	trace.add("file did not change", "the file still holds 640 chars, the editor wanted 719");

	const report = buildDebugReport({
		...BASE,
		before: NOTE,
		bufferAfter: NOTE_WITH_PHOTO,
		fileAfter: NOTE,
		expected: NOTE_WITH_PHOTO,
		entries: trace.entries,
	});

	assert.ok(report.includes("The buffer and the file disagree"));
	assert.ok(report.includes("## Note tail in the editor buffer after the write"));
	assert.ok(report.includes("**file did not change**"));
	assert.ok(
		report.indexOf("## Note tail on disk after the write") <
			report.indexOf("## Note tail in the editor buffer after the write"),
		"the file comes first because it is the truth",
	);
	assert.ok(report.includes("- in the note file after the write: " + NOTE.length + " chars"));
	assert.ok(report.includes("- in the editor buffer after the write: " + NOTE_WITH_PHOTO.length + " chars"));
});

test("the report shows the plan, the trace and the three text lengths", () => {
	const trace = createTrace();
	trace.add("view chosen", "текен 3.md — matched the preferred path");
	trace.add("vault write", "multiline\nsecond line");

	const report = buildDebugReport({
		...BASE,
		plan: { mode: "created", line: 12, ch: 4, text: "\n\n## Галерея\n\n> [!cc-gallery]" },
		before: "one\ntwo",
		bufferAfter: null,
		fileAfter: "one\ntwo\nthree",
		expected: "one\ntwo\nthree\nfour",
		entries: trace.entries,
	});

	assert.ok(report.includes("- mode: `created`"));
	assert.ok(report.includes("- position: line 12, ch 4"));
	assert.ok(report.includes("> [!cc-gallery]"), "the inserted text is dumped");
	assert.ok(report.includes("**view chosen**: текен 3.md — matched the preferred path"));
	assert.ok(report.includes("**vault write**"), "a multiline value becomes a block");
	assert.ok(report.includes("- before: 7 chars"));
	assert.ok(report.includes("- in the note file after the write: 13 chars"));
	assert.ok(report.includes("- in the editor buffer after the write: (no editor involved)"));
	assert.ok(report.includes("- the plugin wanted: 18 chars"));
});

test("an entirely empty attempt still renders a usable note", () => {
	const report = buildDebugReport({ ...BASE, before: "", fileAfter: "", expected: null });
	assert.ok(report.startsWith("# Camera 360Link — last insertion attempt"));
	assert.ok(report.includes("(no headings in the note)"));
	assert.ok(report.includes("(nothing was recorded)"));
	assert.ok(!report.includes("## Note tail the plugin wanted"), "no wanted text, no empty section");
});
