import { test } from "node:test";
import { strict as assert } from "node:assert";
import {
	countOccurrences,
	findRawCounterpart,
	removePhotoFromNote,
	tidyGallerySeparators,
} from "../src/gallery-remove";

const P = "Camera Captures/PlayStation 1/текен 3";
const HEADING = "## 📸 Фотография моей копии";

const noteWith = (lines: string[]): string => [HEADING, "", "> [!cc-gallery]", ...lines, "", "---", "", "## Заметки"].join("\n");

test("a photo is removed together with its separator", () => {
	const note = noteWith([
		"> ![[Первый.jpg|400]]".replace("Первый", P + " №1"),
		">",
		"> ![[Второй.jpg|400]]".replace("Второй", P + " №2"),
	]);

	const result = removePhotoFromNote(note, P + " №1");
	assert.ok(result, "the removal produced new text");
	assert.ok(!result.includes(P + " №1"), "the photo is gone");
	assert.ok(result.includes(P + " №2"), "the other photo survived");
	assert.ok(
		result.includes("> [!cc-gallery]\n> ![[Camera Captures/PlayStation 1/текен 3 №2.jpg|400]]"),
		"no separator is left directly under the header",
	);
});

test("removing the last photo leaves no trailing separator", () => {
	const note = noteWith(["> ![" + "[" + P + " №1.jpg|400]]", ">", "> ![[" + P + " №2.jpg|400]]"]);
	const result = removePhotoFromNote(note, P + " №2");
	assert.ok(result);
	assert.ok(!/\n>\s*\n\s*---/.test(result), "no bare quote line before the rule");
	assert.ok(result.includes("> ![[Camera Captures/PlayStation 1/текен 3 №1.jpg|400]]\n\n---"));
});

test("a middle photo leaves exactly one separator between its neighbours", () => {
	const note = noteWith([
		"> ![[" + P + " №1.jpg|400]]",
		">",
		"> ![[" + P + " №2.jpg|400]]",
		">",
		"> ![[" + P + " №3.jpg|400]]",
	]);
	const result = removePhotoFromNote(note, P + " №2");
	assert.ok(result);
	assert.ok(!result.includes("№2"), "the removed photo is gone");
	assert.equal(
		result.split("\n").filter((line) => line.trim() === ">").length,
		1,
		"the two separators collapsed into one",
	);
});

test("the only photo leaves an empty callout, not a stray gap", () => {
	const note = noteWith(["> ![[" + P + " №1.jpg|400]]", ">"]);
	const result = removePhotoFromNote(note, P + " №1");
	assert.ok(result);
	assert.ok(result.includes("> [!cc-gallery]\n\n---"), "the callout keeps only its header");
});

test("a path that is not in the note reports no change", () => {
	assert.equal(removePhotoFromNote(noteWith(["> ![[" + P + " №1.jpg|400]]"]), P + " №9"), null);
	assert.equal(removePhotoFromNote("## Пусто", P + " №1"), null);
	assert.equal(removePhotoFromNote("", P), null);
	assert.equal(removePhotoFromNote("текст", ""), null);
});

test("a markdown-style embed is removed as well", () => {
	const note = noteWith(["![" + P + " №1.jpg](" + P + " №1.jpg)"]);
	const result = removePhotoFromNote(note, P + " №1.jpg");
	assert.ok(result);
	assert.ok(!result.includes("№1"), "removed by path substring");
});

test("a foreign callout is not reformatted", () => {
	const note = [
		"> [!note] Заголовок",
		">",
		"> текст",
		">",
		"> ещё текст",
		"",
		HEADING,
		"",
		"> [!cc-gallery]",
		"> ![[" + P + " №1.jpg|400]]",
	].join("\n");

	const result = removePhotoFromNote(note, P + " №1");
	assert.ok(result);
	assert.ok(
		result.includes("> [!note] Заголовок\n>\n> текст\n>\n> ещё текст"),
		"the foreign callout keeps its own gaps",
	);
});

test("tidyGallerySeparators is idempotent", () => {
	const lines = ["## H", "", "> [!cc-gallery]", ">", "> ![[" + P + " №1.jpg|400]]", ">", ">", ">"];
	const once = tidyGallerySeparators(lines);
	const twice = tidyGallerySeparators(once);
	assert.deepEqual(once, twice);
	assert.deepEqual(once, ["## H", "", "> [!cc-gallery]", "> ![[" + P + " №1.jpg|400]]"]);
});

test("a note without a gallery is returned untouched", () => {
	const lines = ["# Заметка", "", "текст", "", "> цитата", ">", "> вторая строка"];
	assert.deepEqual(tidyGallerySeparators(lines), lines);
});

test("occurrences are counted for duplicate warnings", () => {
	assert.equal(countOccurrences("a.jpg and a.jpg", "a.jpg"), 2);
	assert.equal(countOccurrences("nothing", "a.jpg"), 0);
	assert.equal(countOccurrences("anything", ""), 0);
});

test("the raw original is matched by name, not by extension", () => {
	const files = [
		{ basename: "текен 3 №1", path: "raw/текен 3 №1.png" },
		{ basename: "Tekken 3(J) №1", path: "raw/Tekken 3(J) №1.png" },
	];
	assert.deepEqual(findRawCounterpart(files, "текен 3 №1"), files[0]);
	assert.equal(findRawCounterpart(files, "текен 3 №2"), null);
	assert.equal(findRawCounterpart(files, ""), null);
});
