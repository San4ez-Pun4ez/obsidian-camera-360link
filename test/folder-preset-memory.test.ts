import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	FolderPresetMemoryEntry,
	forgetPresetFromMemory,
	MAX_FOLDER_MEMORY,
	rememberFolderPreset,
	resolveFolderMemoryPreset,
	sanitizeFolderPresetMemory,
} from "../src/folder-preset-memory";

/**
 * The folder → preset memory is pure, so every rule is asserted here: what a
 * stored list is allowed to contain, which folder wins for a note path, and how a
 * manual choice is written down. The one thing this file cannot own is the
 * priority against `presetFolderRules` — that lives in `main.ts` and is checked by
 * reading the source below.
 */

/** a pair, so the fixtures stay readable */
function pair(folder: string, presetId: string): FolderPresetMemoryEntry {
	return { folder, presetId };
}

// ---------------------------------------------------------------- sanitize

test("a non-array stored value becomes an empty list", () => {
	assert.deepEqual(sanitizeFolderPresetMemory(undefined), []);
	assert.deepEqual(sanitizeFolderPresetMemory(null), []);
	assert.deepEqual(sanitizeFolderPresetMemory("nonsense"), []);
	assert.deepEqual(sanitizeFolderPresetMemory({ folder: "a", presetId: "b" }), []);
});

test("junk entries and half-filled pairs are dropped", () => {
	const stored = [
		null,
		"string",
		42,
		{ folder: "Collection", presetId: "box-jewel" },
		{ folder: "Collection/Empty", presetId: "   " },
		{ folder: "", presetId: "ratio-4-3" },
		{ presetId: "ratio-1-1" },
		{ folder: "Collection/NoPreset" },
		{ folder: 7, presetId: "ratio-3-2" },
	];

	assert.deepEqual(sanitizeFolderPresetMemory(stored), [pair("Collection", "box-jewel")]);
});

test("folder paths are normalized the way the folder matcher expects", () => {
	const stored = [
		{ folder: "\\Collection\\\\PlayStation 1\\", presetId: " box-jewel " },
		{ folder: "/Collection/", presetId: "ratio-4-3" },
	];

	assert.deepEqual(sanitizeFolderPresetMemory(stored), [
		pair("Collection/PlayStation 1", "box-jewel"),
		pair("Collection", "ratio-4-3"),
	]);
});

test("a duplicated folder keeps the last preset and one entry", () => {
	const stored = [
		{ folder: "Collection", presetId: "ratio-4-3" },
		{ folder: "Collection/", presetId: "box-jewel" },
	];

	const clean = sanitizeFolderPresetMemory(stored);
	assert.equal(clean.length, 1, "one entry per folder");
	assert.equal(clean[0].presetId, "box-jewel", "the most recent choice wins");
});

// ---------------------------------------------------------------- resolve

test("a note in a remembered folder gets its preset", () => {
	const memory = [pair("Collection", "box-jewel")];
	assert.equal(resolveFolderMemoryPreset("Collection/Tekken 3.md", memory), "box-jewel");
});

test("a note in a nested subfolder inherits the parent memory", () => {
	const memory = [pair("Collection", "box-jewel")];
	assert.equal(resolveFolderMemoryPreset("Collection/PlayStation 1/Tekken 3.md", memory), "box-jewel");
});

test("the most specific remembered folder wins", () => {
	const memory = [pair("Collection", "ratio-4-3"), pair("Collection/PlayStation 1", "box-jewel")];
	assert.equal(resolveFolderMemoryPreset("Collection/PlayStation 1/Tekken 3.md", memory), "box-jewel");
	// the shorter one still applies where the longer one does not
	assert.equal(resolveFolderMemoryPreset("Collection/SNES/Mario.md", memory), "ratio-4-3");
});

test("a sibling folder with a shared prefix does not match", () => {
	const memory = [pair("Collection/PlayStation 2", "box-dvd")];
	assert.equal(resolveFolderMemoryPreset("Collection/PlayStation 2 Beta/Note.md", memory), null);
});

test("an unrelated path and an empty memory answer null", () => {
	assert.equal(resolveFolderMemoryPreset("Notes/Idea.md", [pair("Collection", "box-jewel")]), null);
	assert.equal(resolveFolderMemoryPreset("Collection/Note.md", []), null);
	assert.equal(resolveFolderMemoryPreset("Collection/Note.md", undefined), null);
	assert.equal(resolveFolderMemoryPreset("", [pair("Collection", "box-jewel")]), null);
});

test("a preset that is not in the available list is ignored", () => {
	const memory = [pair("Collection", "deleted-custom"), pair("Collection/PlayStation 1", "box-jewel")];
	const available = ["original", "ratio-4-3", "box-jewel"];

	assert.equal(
		resolveFolderMemoryPreset("Collection/SNES/Mario.md", memory, available),
		null,
		"a dead id must not be applied: it would fall back to the first preset",
	);
	assert.equal(resolveFolderMemoryPreset("Collection/PlayStation 1/Tekken 3.md", memory, available), "box-jewel");
});

test("without an availability list the stored id is returned as it is", () => {
	const memory = [pair("Collection", "pack-only-preset")];
	assert.equal(resolveFolderMemoryPreset("Collection/Note.md", memory), "pack-only-preset");
});

test("junk inside a memory array is skipped instead of crashing", () => {
	const memory = [
		null as unknown as FolderPresetMemoryEntry,
		{ folder: "Collection", presetId: "box-jewel" },
		{} as FolderPresetMemoryEntry,
	];
	assert.equal(resolveFolderMemoryPreset("Collection/Note.md", memory), "box-jewel");
});

// ---------------------------------------------------------------- remember

test("a new pair is appended and the input array is not mutated", () => {
	const before: FolderPresetMemoryEntry[] = [pair("Collection", "box-jewel")];
	const after = rememberFolderPreset(before, "Collection/SNES", "ratio-4-3");

	assert.equal(after.length, 2);
	assert.deepEqual(after[1], pair("Collection/SNES", "ratio-4-3"));
	assert.equal(before.length, 1, "the input list is untouched: the caller assigns the result");
	assert.notEqual(after, before, "a new array, so the settings assignment is visible");
});

test("remembering the same folder overwrites it and moves it to the end", () => {
	const before = [pair("Collection", "box-jewel"), pair("Collection/SNES", "ratio-4-3")];
	const after = rememberFolderPreset(before, "Collection", "ratio-1-1");

	assert.equal(after.length, 2, "no duplicate folder");
	assert.deepEqual(
		after.map((entry) => entry.folder),
		["Collection/SNES", "Collection"],
		"the touched folder becomes the newest entry",
	);
	assert.equal(after[1].presetId, "ratio-1-1");
});

test("a folder written with slashes or backslashes is the same folder", () => {
	const before = [pair("Collection/PlayStation 1", "box-jewel")];
	const after = rememberFolderPreset(before, "\\Collection\\\\PlayStation 1\\", "ratio-1-1");

	assert.equal(after.length, 1);
	assert.equal(after[0].presetId, "ratio-1-1");
});

test("an empty folder or an empty preset changes nothing", () => {
	const before = [pair("Collection", "box-jewel")];
	assert.deepEqual(rememberFolderPreset(before, "", "ratio-4-3"), before);
	assert.deepEqual(rememberFolderPreset(before, "   ", "ratio-4-3"), before);
	assert.deepEqual(rememberFolderPreset(before, "Collection/SNES", "  "), before);
});

test("junk passed as the current memory is repaired rather than trusted", () => {
	const after = rememberFolderPreset(
		[{ folder: "Collection", presetId: "  " } as FolderPresetMemoryEntry],
		"Collection/SNES",
		"ratio-4-3",
	);
	assert.deepEqual(after, [pair("Collection/SNES", "ratio-4-3")]);
});

test("the list is capped, and the oldest entries fall off the front", () => {
	let memory: FolderPresetMemoryEntry[] = [];
	for (let i = 0; i < MAX_FOLDER_MEMORY + 5; i += 1) {
		memory = rememberFolderPreset(memory, "Folder " + i, "preset-" + i);
	}

	assert.equal(memory.length, MAX_FOLDER_MEMORY);
	assert.equal(memory[0].folder, "Folder 5", "the first five fell off");
	assert.equal(memory[memory.length - 1].folder, "Folder " + (MAX_FOLDER_MEMORY + 4));
});

test("a folder in active use is refreshed rather than expired", () => {
	let memory: FolderPresetMemoryEntry[] = [];
	for (let i = 0; i < MAX_FOLDER_MEMORY; i += 1) {
		memory = rememberFolderPreset(memory, "Folder " + i, "preset-" + i);
	}
	// the oldest folder is used again: it must move to the end, not fall off
	memory = rememberFolderPreset(memory, "Folder 0", "ratio-1-1");

	assert.equal(memory.length, MAX_FOLDER_MEMORY);
	assert.equal(memory[memory.length - 1].folder, "Folder 0");
	assert.equal(memory[memory.length - 1].presetId, "ratio-1-1");
});

// ---------------------------------------------------------------- forget

test("deleting a preset drops every memory that points at it", () => {
	const before = [
		pair("Collection", "custom-a"),
		pair("Collection/SNES", "ratio-4-3"),
		pair("Collection/PlayStation 1", "custom-a"),
	];

	const after = forgetPresetFromMemory(before, "custom-a");
	assert.deepEqual(after, [pair("Collection/SNES", "ratio-4-3")]);
	assert.equal(before.length, 3, "the input list is untouched");
});

test("forgetting an unknown or empty preset is a no-op", () => {
	const before = [pair("Collection", "box-jewel")];
	assert.deepEqual(forgetPresetFromMemory(before, "never-used"), before);
	assert.deepEqual(forgetPresetFromMemory(before, ""), before);
	assert.deepEqual(forgetPresetFromMemory(undefined, "box-jewel"), []);
});

// ---------------------------------------------------------------- idempotency

test("remembering the same choice twice leaves one identical entry", () => {
	const once = rememberFolderPreset([], "Collection", "box-jewel");
	const twice = rememberFolderPreset(once, "Collection", "box-jewel");

	assert.deepEqual(twice, once);
	assert.equal(twice.length, 1);
	// and the memory keeps answering with the preset it was given: nothing rewrites
	// it on resolution, so opening a note cannot start a feedback loop
	assert.equal(resolveFolderMemoryPreset("Collection/Note.md", twice), "box-jewel");
});

// ---------------------------------------------------------------- wiring

const ROOT = process.cwd();

test("the settings type, the defaults and the migration all know the field", () => {
	const settings = readFileSync(join(ROOT, "src/settings.ts"), "utf8");

	assert.ok(settings.includes("folderPresetMemory: FolderPresetMemoryEntry[]"), "the typed field is missing");
	assert.ok(settings.includes("folderPresetMemory: [],"), "the default is missing");
	assert.ok(
		settings.includes("merged.folderPresetMemory = sanitizeFolderPresetMemory(merged.folderPresetMemory)"),
		"the migration does not repair a stored list",
	);
});

test("a rule wins over the memory, and both are resolved against the live preset list", () => {
	const main = readFileSync(join(ROOT, "src/main.ts"), "utf8");

	assert.ok(main.includes("resolvePresetForPath(file.path"), "the rule is not consulted");
	assert.ok(main.includes("resolveFolderMemoryPreset(file.path"), "the memory is not consulted");
	assert.ok(
		main.includes("const chosen = ruled ?? resolveFolderMemoryPreset("),
		"the rule must be evaluated first, the memory only as a fallback",
	);
});

test("the panel writes a memory only where no rule applies, and cleans it on delete", () => {
	const view = readFileSync(join(ROOT, "src/ui/CameraView.ts"), "utf8");

	assert.ok(view.includes("rememberFolderPreset("), "a manual choice is never remembered");
	assert.ok(view.includes("forgetPresetFromMemory("), "a deleted preset stays in the memory");
	assert.ok(
		view.includes("const ruled = resolvePresetForPath(note.path"),
		"the panel must not remember a folder that a rule already governs",
	);
	assert.ok(view.includes("file.parent?.path"), "the folder is not taken from the note path");
	assert.ok(view.includes("this.rememberPresetForFolder(id)"), "the selector change does not record anything");
});
