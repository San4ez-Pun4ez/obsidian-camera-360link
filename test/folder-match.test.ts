import { test } from "node:test";
import { strict as assert } from "node:assert";
import { isInFolders, matchesFolderList, normalizeFolderList } from "../src/folder-match";

test("a multiline list is split, trimmed and cleaned", () => {
	assert.deepEqual(normalizeFolderList("Projects\n  Collection  \n\n"), ["Projects", "Collection"]);
});

test("slashes and backslashes are normalized away", () => {
	assert.deepEqual(normalizeFolderList("/Projects/\nCollection\\\\Sub\\"), ["Projects", "Collection/Sub"]);
});

test("an empty or whitespace-only list yields nothing", () => {
	assert.deepEqual(normalizeFolderList(""), []);
	assert.deepEqual(normalizeFolderList("   \n\n  "), []);
});

test("a note directly inside a folder matches", () => {
	assert.equal(isInFolders("Projects/Note.md", ["Projects"]), true);
});

test("a note in a nested subfolder matches the parent", () => {
	assert.equal(isInFolders("Projects/Alpha/Note.md", ["Projects"]), true);
	assert.equal(isInFolders("Projects/Alpha/Beta/Note.md", ["Projects"]), true);
});

test("a note in a sibling folder with a shared prefix does not match", () => {
	assert.equal(isInFolders("ProjectsOld/Note.md", ["Projects"]), false);
	assert.equal(isInFolders("Projects/Note.md", ["Collection"]), false);
});

test("one matching folder out of several is enough", () => {
	assert.equal(isInFolders("Collection/N64/Note.md", ["Projects", "Collection"]), true);
});

test("a nested folder path in the list matches only inside itself", () => {
	assert.equal(isInFolders("Collection/N64/Note.md", ["Collection/N64"]), true);
	assert.equal(isInFolders("Collection/PS2/Note.md", ["Collection/N64"]), false);
});

test("an empty list never matches", () => {
	assert.equal(isInFolders("Projects/Note.md", []), false);
	assert.equal(matchesFolderList("Projects/Note.md", ""), false);
});

test("a note in the vault root does not match a folder", () => {
	assert.equal(isInFolders("Note.md", ["Projects"]), false);
});

test("the raw setting value works end to end", () => {
	const raw = "📦 Моя коллекция\nCamera Captures";
	assert.equal(matchesFolderList("📦 Моя коллекция/N64/Заметка.md", raw), true);
	assert.equal(matchesFolderList("Other/Заметка.md", raw), false);
});

test("backslashes in the note path are tolerated", () => {
	assert.equal(isInFolders("Projects\\Alpha\\Note.md", ["Projects"]), true);
});
