import { test } from "node:test";
import { strict as assert } from "node:assert";
import type { FolderFile } from "../src/gallery-fill";
import { isImageFile, missingPhotos, notePhotos, photoIndex } from "../src/gallery-fill";

const FOLDER = "Camera Captures/PlayStation 1";

function file(name: string): FolderFile {
	const dot = name.lastIndexOf(".");
	return {
		path: FOLDER + "/" + name,
		name,
		basename: dot > 0 ? name.slice(0, dot) : name,
	};
}

test("only image files are candidates", () => {
	assert.equal(isImageFile("a.jpg"), true);
	assert.equal(isImageFile("a.JPEG"), true);
	assert.equal(isImageFile("a.webp"), true);
	assert.equal(isImageFile("a.png"), true);
	assert.equal(isImageFile("a.md"), false);
	assert.equal(isImageFile("a"), false);
});

test("the index is read from the part after the note title", () => {
	const base = "текен 3";
	assert.equal(photoIndex("текен 3 (2026-12-07 00-29-07) №16", base), 16);
	assert.equal(photoIndex("текен 3 №2", base), 2);
	assert.equal(photoIndex("текен 3 #7", base), 7);
	assert.equal(photoIndex("текен 3 (5)", base), 5);
	assert.equal(photoIndex("текен 3-9", base), 9);
});

test("a file of another note is not mine, even in the same folder", () => {
	const base = "текен 3";
	assert.equal(photoIndex("Tekken 3(J) (2026-12-06 21-49-14) №1", base), null);
	assert.equal(photoIndex("Other note №3", base), null);
});

test("digits in the title or in the date are not mistaken for an index", () => {
	assert.equal(photoIndex("2026 12 07", "2026"), null);
	assert.equal(photoIndex("note 2 (2026-12-07 00-29-07)", "note 2"), null);
});

test("photos of this note come back in numeric index order, not lexical", () => {
	const files = [
		file("текен 3 (2026-12-07 00-29-07) №10.jpg"),
		file("текен 3 (2026-12-07 00-15-28) №2.jpg"),
		file("текен 3 (2026-12-06 23-55-07) №1.jpg"),
		file("Tekken 3(J) (2026-12-06 21-49-14) №1.jpg"),
		file("notes.md"),
	];

	const picked = notePhotos(files, "текен 3").map((entry) => entry.basename);
	assert.deepEqual(picked, [
		"текен 3 (2026-12-06 23-55-07) №1",
		"текен 3 (2026-12-07 00-15-28) №2",
		"текен 3 (2026-12-07 00-29-07) №10",
	]);
});

test("an already embedded photo is not offered again", () => {
	const files = [file("текен 3 №1.jpg"), file("текен 3 №2.jpg"), file("текен 3 №3.jpg")];
	const note = [
		"## 📸 Фотография моей копии",
		"",
		"> [!cc-gallery]",
		"> ![[Camera Captures/PlayStation 1/текен 3 №1.jpg|400]]",
		">",
		"> ![[Camera Captures/PlayStation 1/текен 3 №3.jpg|400]]",
	].join("\n");

	const waiting = missingPhotos(files, note, "текен 3").map((entry) => entry.basename);
	assert.deepEqual(waiting, ["текен 3 №2"]);
});

test("an empty gallery means every photo is missing", () => {
	const files = [file("текен 3 №1.jpg"), file("текен 3 №2.jpg")];
	const note = "## 📸 Фотография моей копии\n\n> [!cc-gallery]\n";
	assert.equal(missingPhotos(files, note, "текен 3").length, 2);
});

test("a full gallery offers nothing", () => {
	const files = [file("текен 3 №1.jpg")];
	const note = "> ![[Camera Captures/PlayStation 1/текен 3 №1.jpg|400]]";
	assert.deepEqual(missingPhotos(files, note, "текен 3"), []);
});

test("an empty folder or a missing note title is handled", () => {
	assert.deepEqual(notePhotos([], "текен 3"), []);
	assert.deepEqual(notePhotos([file("текен 3 №1.jpg")], ""), []);
	assert.deepEqual(missingPhotos([file("текен 3 №1.jpg")], "text", "другая"), []);
});

test("the real folder shape of a shoot is ordered end to end", () => {
	const names = [
		"текен 3 (2026-12-06 23-04-33) №1.jpg",
		"текен 3 (2026-12-06 23-52-54) №10.jpg",
		"текен 3 (2026-12-06 23-53-06) №11.jpg",
		"текен 3 (2026-12-06 23-09-35) №6.jpg",
		"текен 3 (2026-12-07 00-15-20) №14.jpg",
	];
	const picked = notePhotos(names.map(file), "текен 3").map((entry) => photoIndex(entry.basename, "текен 3"));
	assert.deepEqual(picked, [1, 6, 10, 11, 14]);
});
