import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
	bulkDeleteControl,
	DELETE_ICON,
	photoCheckSpec,
	photoDeleteControl,
	selectToggleSpec,
	selectionCountLabel,
	selectionPanelSpec,
	type Translate,
} from "../src/ui/gallery-controls";
import { applyGalleryPlan, planGalleryInsertion } from "../src/gallery-plan";
import { removePhotosFromNote, tidyGallerySeparators } from "../src/gallery-remove";

/**
 * A stand-in for the real translator.
 *
 * The real one looks the key up in a dictionary and substitutes the variables into
 * that *value*; this mock has no dictionary, so it appends the variables to the key
 * instead. Either way the assertion can see whether the count reached the label,
 * which is the thing under test.
 */
const t: Translate = (key, vars) => {
	if (!vars) return key;
	const values = Object.keys(vars).map((name) => String(vars[name]));
	return key + " " + values.join(" ");
};

const ROOT = process.cwd();

/** the note a template ships: an empty callout in the middle, under its own heading */
const TEMPLATE = [
	"# Tekken 3",
	"",
	"## 📸 Фотография моей копии",
	"",
	"> [!cc-gallery]",
	"",
	"---",
	"",
	"## Заметки",
	"",
	"Текст после галереи.",
];

const PHOTO_1 = "Camera Captures/PlayStation 1/текен 3 №1.jpg";
const PHOTO_2 = "Camera Captures/PlayStation 1/текен 3 №2.jpg";

/** the note after the plugin inserted two photos into the template callout */
function noteWithTwoPhotos(): string[] {
	const first = planGalleryInsertion(TEMPLATE, "## Галерея", ["![[" + PHOTO_1 + "|400]]"]);
	const once = applyGalleryPlan(TEMPLATE, first.plan);
	const second = planGalleryInsertion(once, "## Галерея", ["![[" + PHOTO_2 + "|400]]"]);
	return applyGalleryPlan(once, second.plan);
}

// ---------------------------------------------------------------- the icon

test("the delete icon is the Lucide trash Obsidian ships", () => {
	assert.equal(DELETE_ICON, "trash-2");
});

test("the per-photo button is icon only, always enabled, with an accessible name", () => {
	const spec = photoDeleteControl(t);
	assert.equal(spec.icon, DELETE_ICON);
	assert.equal(spec.label, "", "an icon over a photograph must not carry a word");
	assert.equal(spec.disabled, false);
	assert.ok(spec.title.length > 0, "a screen reader has nothing else to read");
});

test("the bulk button carries the same trash icon and the count", () => {
	const spec = bulkDeleteControl(t, 3);
	assert.equal(spec.icon, DELETE_ICON);
	assert.ok(spec.label.includes("3"), "the number of photos at stake is in the label: " + spec.label);
	assert.equal(spec.disabled, false);
});

test("the bulk button is disabled, not hidden, when nothing is selected", () => {
	for (const count of [0, -3, Number.NaN]) {
		const spec = bulkDeleteControl(t, count);
		assert.equal(spec.disabled, true, "count " + count + " must disable the button");
	}
});

test("a fractional or negative count is normalised before it reaches the label", () => {
	assert.ok(bulkDeleteControl(t, 2.7).label.includes("2"));
	assert.equal(bulkDeleteControl(t, 2.7).label.includes("2.7"), false);
	assert.equal(bulkDeleteControl(t, -1).disabled, true);
});

test("the selection bar is visible in select mode even with nothing ticked", () => {
	// hiding the bar at zero removed the delete control exactly when the user was
	// looking for it, which reads as "the button disappeared"
	assert.equal(selectionPanelSpec(t, true, 0).visible, true);
	assert.equal(selectionPanelSpec(t, false, 4).visible, false, "the bar belongs to select mode");
});

test("the bar reports both the counter and the button state", () => {
	const empty = selectionPanelSpec(t, true, 0);
	assert.ok(empty.countLabel.includes("0"));
	assert.equal(empty.remove.disabled, true);

	const two = selectionPanelSpec(t, true, 2);
	assert.ok(two.countLabel.includes("2"));
	assert.equal(two.remove.disabled, false);
	assert.equal(two.remove.icon, DELETE_ICON);
});

test("the counter and the toggle have their own labels", () => {
	assert.ok(selectionCountLabel(t, 5).includes("5"));
	assert.notEqual(selectToggleSpec(t, false).label, selectToggleSpec(t, true).label);
	assert.equal(selectToggleSpec(t, true).disabled, false);
});

test("the checkbox shows a check mark only when selected", () => {
	assert.equal(photoCheckSpec(t, false).label, "");
	assert.equal(photoCheckSpec(t, true).label, "✓");
	assert.ok(photoCheckSpec(t, true).title.length > 0);
});

// ---------------------------------------------------------------- the wiring

test("the renderer really calls setIcon for both delete buttons", () => {
	const source = readFileSync(join(ROOT, "src/ui/gallery-photos.ts"), "utf8");

	assert.ok(/import\s*\{[^}]*setIcon[^}]*\}\s*from\s*"obsidian"/.test(source), "setIcon is imported");
	assert.ok(source.includes("setIcon(remove, spec.icon)"), "the per-photo button gets the icon");
	assert.ok(source.includes("setIcon(del, spec.icon)"), "the bulk button gets the icon");
});

test("no glyph character stands in for the icon any more", () => {
	const source = readFileSync(join(ROOT, "src/ui/gallery-photos.ts"), "utf8");
	assert.equal(source.includes('text: "×"'), false, "the multiplication sign was a placeholder, not an icon");
});

test("the bulk label goes into a child span so setIcon is never wiped", () => {
	const source = readFileSync(join(ROOT, "src/ui/gallery-photos.ts"), "utf8");

	// writing the text of the button itself would replace its children, SVG included
	assert.equal(/\bdel\.setText\(/.test(source), false, "never setText on the icon host");
	assert.ok(source.includes("PANEL_DELETE_LABEL_CLASS"), "the label has its own span");
});

test("both delete buttons carry an accessible name", () => {
	const source = readFileSync(join(ROOT, "src/ui/gallery-photos.ts"), "utf8");
	assert.ok(/attr:\s*\{\s*"aria-label":\s*spec\.title,\s*title:\s*spec\.title\s*\}/.test(source));
	assert.ok(source.includes('del.setAttr("aria-label", spec.title)'));
});

// ---------------------------------------------------------------- the removal

test("deleting the only photo leaves a clean callout and no floating quote", () => {
	const inserted = noteWithTwoPhotos();
	const oneRemoved = removePhotosFromNote(inserted.join("\n"), [PHOTO_1]);
	assert.ok(oneRemoved);

	const bothRemoved = removePhotosFromNote(oneRemoved.text, [PHOTO_2]);
	assert.ok(bothRemoved);

	const lines = bothRemoved.text.split("\n");
	assert.equal(lines.filter((line) => line.trim() === ">").length, 0, "no bare quote survives");
	assert.equal(
		lines.filter((line) => /^>\s*\[!cc-gallery\]/i.test(line)).length,
		1,
		"the callout header stays",
	);
	assert.ok(bothRemoved.text.includes("---"), "the rest of the note is untouched");
	assert.ok(bothRemoved.text.includes("Текст после галереи."));
});

test("deleting one of two photos leaves exactly one separator", () => {
	const inserted = noteWithTwoPhotos();
	const result = removePhotosFromNote(inserted.join("\n"), [PHOTO_1]);
	assert.ok(result);

	assert.equal(result.text.includes(PHOTO_1), false);
	assert.ok(result.text.includes(PHOTO_2), "the other photo stays");

	const lines = result.text.split("\n");
	const header = lines.findIndex((line) => /^>\s*\[!cc-gallery\]/i.test(line));
	const body = lines.slice(header + 1).filter((line) => line.trim().startsWith(">"));
	assert.deepEqual(body, ["> ![[Camera Captures/PlayStation 1/текен 3 №2.jpg|400]]"]);
});

test("a batch of one still leaves the note tidy", () => {
	const inserted = noteWithTwoPhotos();
	const result = removePhotosFromNote(inserted.join("\n"), [PHOTO_1, PHOTO_2]);
	assert.ok(result);
	assert.deepEqual(result.removed.slice().sort(), [PHOTO_1, PHOTO_2].sort());
	assert.equal(result.text.split("\n").filter((line) => line.trim() === ">").length, 0);
});

test("tidy is idempotent, so a second pass changes nothing", () => {
	const inserted = noteWithTwoPhotos();
	const result = removePhotosFromNote(inserted.join("\n"), [PHOTO_1]);
	assert.ok(result);

	const lines = result.text.split("\n");
	assert.deepEqual(tidyGallerySeparators(lines), lines);
});

test("the stylesheet reveals the delete controls without a hover pointer", () => {
	const css = readFileSync(join(ROOT, "styles.css"), "utf8");
	assert.ok(/@media\s*\(hover:\s*none\)/.test(css), "a touch device never fires :hover");
	assert.ok(css.includes(".cc-photo-remove svg"), "the icon is sized, not the glyph");
	assert.ok(css.includes(".cc-gallery-selection-delete:disabled"), "the disabled state is styled");
});
