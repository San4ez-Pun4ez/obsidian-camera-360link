import { test } from "node:test";
import { strict as assert } from "node:assert";
import { countOccurrences, removePhotosFromNote } from "../src/gallery-remove";

const P = "Camera Captures/PlayStation 1/текен 3";
const HEADING = "## 📸 Фотография моей копии";

const embed = (n: number): string => "> ![[" + P + " №" + n + ".jpg|400]]";

const noteOf = (copies: number[]): string =>
	[
		HEADING,
		"",
		"> [!cc-gallery]",
		...copies.flatMap((n, index) => (index ? [">", embed(n)] : [embed(n)])),
		"",
		"---",
		"",
		"## Заметки",
	].join("\n");

const gaps = (text: string): number => text.split("\n").filter((line) => line.trim() === ">").length;

test("two of four photos are removed and the survivors stay separated once", () => {
	const note = noteOf([1, 2, 3, 4]);
	const result = removePhotosFromNote(note, [P + " №2.jpg", P + " №4.jpg"]);

	assert.ok(result);
	assert.deepEqual(result.removed.sort(), [P + " №2.jpg", P + " №4.jpg"].sort());
	assert.ok(!result.text.includes("№2"));
	assert.ok(!result.text.includes("№4"));
	assert.ok(result.text.includes("№1"));
	assert.ok(result.text.includes("№3"));
	// photos 1 and 3 are neighbours now, so exactly one separator stays between them
	assert.equal(gaps(result.text), 1);
	assert.ok(
		result.text.includes(embed(1) + "\n>\n" + embed(3)),
		"the surviving photos sit in separate paragraphs",
	);
});

test("removing three of five leaves exactly one separator for two survivors", () => {
	const note = noteOf([1, 2, 3, 4, 5]);
	const result = removePhotosFromNote(note, [P + " №2.jpg", P + " №4.jpg", P + " №5.jpg"]);

	assert.ok(result);
	assert.equal(gaps(result.text), 1);
	assert.ok(result.text.includes("№1"));
	assert.ok(result.text.includes("№3"));
});

test("removing every photo leaves only the callout header", () => {
	const note = noteOf([1, 2, 3]);
	const result = removePhotosFromNote(note, [P + " №1.jpg", P + " №2.jpg", P + " №3.jpg"]);

	assert.ok(result);
	assert.equal(result.removed.length, 3);
	assert.ok(result.text.includes("> [!cc-gallery]\n\n---"));
	assert.equal(gaps(result.text), 0);
});

test("paths that are not in the note are reported separately", () => {
	const note = noteOf([1, 2]);
	const result = removePhotosFromNote(note, [P + " №2.jpg", P + " №9.jpg"]);

	assert.ok(result);
	assert.deepEqual(result.removed, [P + " №2.jpg"]);
	assert.ok(result.text.includes("№1"));
	assert.equal(gaps(result.text), 0, "one photo left means no separator under the header");
});

test("nothing mentioned means no change", () => {
	const note = noteOf([1]);
	assert.equal(removePhotosFromNote(note, [P + " №7.jpg"]), null);
	assert.equal(removePhotosFromNote(note, []), null);
	assert.equal(removePhotosFromNote(note, ["", "   "]), null);
	assert.equal(removePhotosFromNote("", [P]), null);
});

test("a duplicated path is removed once and reported once", () => {
	const note = [HEADING, "", "> [!cc-gallery]", embed(1), embed(1), "", "---"].join("\n");
	const result = removePhotosFromNote(note, [P + " №1.jpg", P + " №1.jpg"]);

	assert.ok(result);
	assert.deepEqual(result.removed, [P + " №1.jpg"]);
	assert.ok(!result.text.includes("№1"));
});

test("the batch keeps a foreign callout untouched", () => {
	const note = [
		"> [!note] Служебное",
		">",
		"> текст",
		">",
		"> ещё текст",
		"",
		HEADING,
		"",
		"> [!cc-gallery]",
		embed(1),
		">",
		embed(2),
	].join("\n");

	const result = removePhotosFromNote(note, [P + " №1.jpg", P + " №2.jpg"]);
	assert.ok(result);
	assert.ok(result.text.includes("> [!note] Служебное\n>\n> текст\n>\n> ещё текст"));
});

test("occurrences still count duplicates for a warning", () => {
	const note = noteOf([1, 1]);
	assert.equal(countOccurrences(note, P + " №1.jpg"), 2);
});
