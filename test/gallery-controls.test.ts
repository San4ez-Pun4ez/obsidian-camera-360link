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

function read(relative: string): string {
	return readFileSync(join(ROOT, relative), "utf8");
}

test("the renderer calls the injected setIcon for both delete buttons", () => {
	const shell = read("src/ui/gallery-photos.ts");
	const render = read("src/ui/gallery-render.ts");

	// the Obsidian import lives in the shell, which passes it down
	assert.ok(/import\s*\{[^}]*setIcon[^}]*\}\s*from\s*"obsidian"/.test(shell), "setIcon is imported");
	assert.ok(shell.includes("setIcon,") || shell.includes("setIcon:"), "setIcon is injected into the renderer");
	assert.ok(render.includes("deps.setIcon(remove, spec.icon)"), "the per-photo button gets the icon");
	assert.ok(render.includes("deps.setIcon(del, spec.icon)"), "the bulk button gets the icon");
});

test("the renderer imports nothing from obsidian, so JSDOM can run it", () => {
	const render = read("src/ui/gallery-render.ts");
	assert.equal(
		/from\s+"obsidian"/.test(render),
		false,
		"an obsidian import would make the module untestable outside the app",
	);
});

test("no glyph character stands in for the icon any more", () => {
	const render = read("src/ui/gallery-render.ts");
	assert.equal(render.includes('text: "×"'), false, "the multiplication sign was a placeholder, not an icon");
});

test("the bulk label goes into a child span so setIcon is never wiped", () => {
	const render = read("src/ui/gallery-render.ts");

	// writing the text of the button itself would replace its children, SVG included
	assert.equal(/\bdel\.setText\(/.test(render), false, "never setText on the icon host");
	assert.ok(render.includes("PANEL_DELETE_LABEL_CLASS"), "the label has its own span");
});

test("both delete buttons carry an accessible name", () => {
	const render = read("src/ui/gallery-render.ts");
	assert.ok(
		regexIn(render, 'attr: { "aria-label": spec.title, title: spec.title }'),
		"the per-photo button names itself",
	);
	assert.ok(render.includes('del.setAttr("aria-label", spec.title)'), "the bulk button is re-labelled on sync");
});

/** a plain substring check, written out so the assertion message stays readable */
function regexIn(haystack: string, needle: string): boolean {
	return haystack.split(needle).length > 1;
}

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
	const css = read("styles.css");
	assert.ok(/@media\s*\(hover:\s*none\)/.test(css), "a touch device never fires :hover");
	assert.ok(css.includes(".cc-photo-remove svg"), "the icon is sized, not the glyph");
	assert.ok(css.includes(".cc-gallery-selection-delete:disabled"), "the disabled state is styled");
});

test("the toolbar is not positioned over the grid any more", () => {
	const css = read("styles.css");
	const block = css.slice(css.indexOf(".cc-gallery-toolbar {"));
	const rule = block.slice(0, block.indexOf("}"));

	assert.equal(
		rule.includes("position: absolute"),
		false,
		"`right: 0` against the callout landed on the second photo of a two column grid",
	);
	assert.ok(rule.includes("justify-content: flex-end"), "a right aligned row in the flow instead");
});
