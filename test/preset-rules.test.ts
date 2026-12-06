import { test } from "node:test";
import { strict as assert } from "node:assert";
import { resolvePresetForPath, sanitizePresetRules } from "../src/preset-rules";

const NOTE = "📦 Моя коллекция/📁 Игры (Физические копии)/PlayStation 1/текен 3.md";

test("a note inside the folder gets its preset", () => {
	const rules = [{ folder: "📦 Моя коллекция/📁 Игры (Физические копии)/PlayStation 1", presetId: "box-jewel" }];
	assert.equal(resolvePresetForPath(NOTE, rules), "box-jewel");
});

test("a nested subfolder inherits the rule of its parent", () => {
	const rules = [{ folder: "📦 Моя коллекция", presetId: "four-three" }];
	assert.equal(resolvePresetForPath(NOTE, rules), "four-three");
});

test("a sibling with a shared prefix does not match", () => {
	const rules = [{ folder: "📦 Моя коллекция/PlayStation 2", presetId: "box-dvd" }];
	const path = "📦 Моя коллекция/PlayStation 2 Beta/note.md";
	assert.equal(resolvePresetForPath(path, rules), null);
});

test("the most specific folder wins", () => {
	const rules = [
		{ folder: "📦 Моя коллекция", presetId: "square" },
		{ folder: "📦 Моя коллекция/📁 Игры (Физические копии)/PlayStation 1", presetId: "box-jewel" },
	];
	assert.equal(resolvePresetForPath(NOTE, rules), "box-jewel");
});

test("the order of the rules does not matter for specificity", () => {
	const specific = { folder: "📦 Моя коллекция/📁 Игры (Физические копии)/PlayStation 1", presetId: "box-dvd" };
	const broad = { folder: "📦 Моя коллекция", presetId: "square" };
	assert.equal(resolvePresetForPath(NOTE, [specific, broad]), "box-dvd");
	assert.equal(resolvePresetForPath(NOTE, [broad, specific]), "box-dvd");
});

test("slashes and backslashes are normalized before matching", () => {
	const rules = [{ folder: "\\📦 Моя коллекция\\📁 Игры (Физические копии)\\PlayStation 1\\", presetId: "square" }];
	assert.equal(resolvePresetForPath(NOTE, rules), "square");
});

test("a preset that is not in the current list is ignored", () => {
	const rules = [{ folder: "📦 Моя коллекция", presetId: "box-dvd" }];
	assert.equal(resolvePresetForPath(NOTE, rules, ["original", "square"]), null);
	assert.equal(resolvePresetForPath(NOTE, rules, ["original", "box-dvd"]), "box-dvd");
});

test("half-filled rules are skipped", () => {
	const rules = [
		{ folder: "", presetId: "square" },
		{ folder: "📦 Моя коллекция", presetId: "" },
		{ folder: "   ", presetId: "   " },
	];
	assert.equal(resolvePresetForPath(NOTE, rules), null);
});

test("no rules or no path produces nothing", () => {
	assert.equal(resolvePresetForPath(NOTE, []), null);
	assert.equal(resolvePresetForPath(NOTE, null), null);
	assert.equal(resolvePresetForPath(NOTE, undefined), null);
	assert.equal(resolvePresetForPath("", [{ folder: "📦 Моя коллекция", presetId: "square" }]), null);
});

test("a note outside every folder is untouched", () => {
	const rules = [{ folder: "📦 Моя коллекция", presetId: "square" }];
	assert.equal(resolvePresetForPath("Разное/идеи.md", rules), null);
});

test("sanitizePresetRules drops junk and duplicates", () => {
	const rules = sanitizePresetRules([
		{ folder: " Коллекция ", presetId: " square " },
		{ folder: "Коллекция", presetId: "square" },
		{ folder: "", presetId: "four-three" },
		{ folder: "Другое", presetId: "" },
		null,
		42,
		"строка",
	]);

	assert.deepEqual(rules, [{ folder: "Коллекция", presetId: "square" }]);
});

test("sanitizePresetRules survives a non-array", () => {
	assert.deepEqual(sanitizePresetRules(null), []);
	assert.deepEqual(sanitizePresetRules({ folder: "x", presetId: "y" }), []);
});
