import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { JSDOM } from "jsdom";

import { CALLOUT_TYPE, planGalleryInsertion, sessionInsertTarget } from "../src/gallery-plan";
import { applyPlan } from "../src/insert-plan";
import { STRIP_REMOVE_CLASS, TRASH_ICON, renderStripRemoveButton } from "../src/ui/panel-actions";
import { translate } from "../src/i18n";

/**
 * Three things of 0.8.5 are checked here, none of which needs a running Obsidian:
 *
 * 1. where a manual *Insert into note* of a finished session has to go, and that it
 *    lands inside an existing callout instead of creating a second gallery;
 * 2. the delete button of the session strip, rendered in JSDOM like the gallery
 *    buttons, because a button that carries an SVG is not testable as a string;
 * 3. that the two files JSDOM cannot load actually use them.
 */

const ROOT = process.cwd();

const HEADING = "## 📸 Фотографии";

/** a note whose gallery is the template shape: heading plus an empty callout */
function templateNote(): string {
	return [HEADING, "", "> [!cc-gallery]"].join("\n");
}

/** a note whose callout already holds one photo */
function filledNote(): string {
	return [HEADING, "", "> [!cc-gallery]", "> ![[Camera Captures/Note №1.jpg|400]]"].join("\n");
}

// ---------------------------------------------------------------- where the session goes

test("a note with a gallery sends the session into it, whatever the insertion mode", () => {
	assert.equal(sessionInsertTarget(templateNote().split("\n")), "callout");
	assert.equal(sessionInsertTarget(filledNote().split("\n")), "callout");
});

test("a note without a gallery keeps the caret as the only instruction", () => {
	assert.equal(sessionInsertTarget(["# Заметка", "", "абзац текста"]), "cursor");
	assert.equal(sessionInsertTarget([""]), "cursor");
	assert.equal(sessionInsertTarget([]), "cursor");
});

test("the callout is recognised under any heading, in any case, and while empty", () => {
	const exotic = ["## Просто заголовок", "", "> [!CC-GALLERY]"];
	assert.equal(sessionInsertTarget(exotic), "callout", "an empty callout counts too");
});

test("a session photo lands under the empty template callout, not in a new section", () => {
	const lines = templateNote().split("\n");
	const decision = planGalleryInsertion(lines, "## Gallery", ["![[Camera Captures/Note №1.jpg|400]]"]);

	assert.equal(decision.mode, "callout");

	const result = applyPlan(lines, decision.plan).join("\n");
	assert.equal(result.startsWith(templateNote()), true, "the template callout is kept in place");
	assert.equal(result.includes("> ![[Camera Captures/Note №1.jpg|400]]"), true);
	assert.equal(result.includes("## Gallery"), false, "no second gallery heading is created");
	assert.equal(result.split(CALLOUT_TYPE).length - 1, 1, "exactly one callout, not two");
});

test("a session photo joins a callout that already holds photos, after a separator", () => {
	const lines = filledNote().split("\n");
	const decision = planGalleryInsertion(lines, "## Gallery", ["![[Camera Captures/Note №2.jpg|400]]"]);
	const result = applyPlan(lines, decision.plan).join("\n");

	assert.equal(decision.mode, "callout");
	assert.equal(
		result.includes("> ![[Camera Captures/Note №1.jpg|400]]\n>\n> ![[Camera Captures/Note №2.jpg|400]]"),
		true,
	);
	assert.equal(result.split(CALLOUT_TYPE).length - 1, 1, "no second callout");
});

test("two session photos go in with exactly one separator between them", () => {
	const lines = filledNote().split("\n");
	const decision = planGalleryInsertion(lines, "## Gallery", [
		"![[Camera Captures/Note №2.jpg|400]]",
		"![[Camera Captures/Note №3.jpg|400]]",
	]);
	const result = applyPlan(lines, decision.plan).join("\n");

	assert.equal(
		result.includes("№1.jpg|400]]\n>\n> ![[Camera Captures/Note №2.jpg|400]]\n>\n> ![[Camera Captures/Note №3.jpg|400]]"),
		true,
	);
	assert.equal(/\n>\n>\n/.test(result), false, "no doubled gap");
});

// ---------------------------------------------------------------- the strip button

interface DomInfo {
	cls?: string;
	text?: string;
	attr?: Record<string, string>;
}

interface DomHelpers {
	createEl(this: Element, tag: string, info?: DomInfo): HTMLElement;
	createDiv(this: Element, info?: DomInfo): HTMLDivElement;
	createSpan(this: Element, info?: DomInfo): HTMLSpanElement;
	setText(this: Element, value: string): void;
	empty(this: Element): void;
	addClass(this: Element, ...classes: string[]): void;
	removeClass(this: Element, ...classes: string[]): void;
	setAttr(this: Element, name: string, value: string): void;
}

function apply(el: HTMLElement, info?: DomInfo): void {
	if (!info) return;
	if (info.cls) el.className = info.cls;
	if (info.text !== undefined) el.textContent = info.text;
	if (info.attr) {
		for (const name of Object.keys(info.attr)) el.setAttribute(name, info.attr[name]);
	}
}

/** the DOM helpers Obsidian puts on `Element.prototype` */
function installHelpers(win: JSDOM["window"]): void {
	const proto = win.Element.prototype as unknown as DomHelpers;

	proto.createEl = function (this: Element, tag: string, info?: DomInfo): HTMLElement {
		const el = this.ownerDocument.createElement(tag);
		apply(el, info);
		this.appendChild(el);
		return el;
	};
	proto.createDiv = function (this: Element, info?: DomInfo): HTMLDivElement {
		return proto.createEl.call(this, "div", info) as HTMLDivElement;
	};
	proto.createSpan = function (this: Element, info?: DomInfo): HTMLSpanElement {
		return proto.createEl.call(this, "span", info) as HTMLSpanElement;
	};
	proto.setText = function (this: Element, value: string): void {
		this.textContent = value;
	};
	proto.empty = function (this: Element): void {
		while (this.firstChild) this.removeChild(this.firstChild);
	};
	proto.addClass = function (this: Element, ...classes: string[]): void {
		this.classList.add(...classes);
	};
	proto.removeClass = function (this: Element, ...classes: string[]): void {
		this.classList.remove(...classes);
	};
	proto.setAttr = function (this: Element, name: string, value: string): void {
		this.setAttribute(name, value);
	};
}

function makeDom(): { doc: Document; win: JSDOM["window"] } {
	const dom = new JSDOM("<!doctype html><html><body><div id='cell'></div></body></html>");
	installHelpers(dom.window);
	return { doc: dom.window.document, win: dom.window };
}

/** a translator stub that returns the key, so a test can see which key was used */
const t = (key: string): string => key;

test("the strip button carries the same Lucide trash the gallery uses", () => {
	const icons: string[] = [];
	const { doc } = makeDom();
	const cell = doc.querySelector("#cell") as HTMLElement;

	const button = renderStripRemoveButton(cell, {
		setIcon: (el, icon) => {
			icons.push(icon);
			el.setAttribute("data-icon", icon);
		},
		t,
		onRemove: () => {},
	});

	assert.deepEqual(icons, [TRASH_ICON]);
	assert.equal(TRASH_ICON, "trash-2");
	assert.equal(button.getAttribute("data-icon"), "trash-2");
	assert.equal(button.classList.contains(STRIP_REMOVE_CLASS), true);
	assert.equal(cell.lastElementChild, button, "the button is the last child of its cell");
});

test("the strip button is icon only, with an accessible name and no glyph", () => {
	const { doc } = makeDom();
	const cell = doc.querySelector("#cell") as HTMLElement;
	const button = renderStripRemoveButton(cell, { setIcon: () => {}, t, onRemove: () => {} });

	assert.equal(button.textContent, "", "a glyph next to the icon would look like a second control");
	assert.equal(button.getAttribute("aria-label"), "panel.remove");
	assert.equal(button.getAttribute("title"), "panel.remove");
});

test("pressing the strip button removes exactly one frame", () => {
	let removed = 0;
	const { doc, win } = makeDom();
	const cell = doc.querySelector("#cell") as HTMLElement;

	const button = renderStripRemoveButton(cell, {
		setIcon: () => {},
		t,
		onRemove: () => {
			removed += 1;
		},
	});
	button.dispatchEvent(new win.MouseEvent("click", { bubbles: true, cancelable: true }));

	assert.equal(removed, 1);
});

test("the accessible name of the strip button exists in both languages", () => {
	for (const lang of ["en", "ru"] as const) {
		assert.notEqual(translate(lang, "panel.remove"), "panel.remove", lang + " has no string for panel.remove");
	}
});

// ---------------------------------------------------------------- guards on the files JSDOM cannot load

test("the panel builds the strip button in the module, not with a glyph", () => {
	const source = readFileSync(join(ROOT, "src/ui/CameraView.ts"), "utf8");

	assert.ok(source.includes("renderStripRemoveButton(cell, {"), "the strip must use the shared renderer");
	assert.equal(
		source.includes('cls: "cc-cell-remove"'),
		false,
		"the class comes from panel-actions, so the button cannot keep a text cross",
	);
	assert.equal(source.includes('text: "×"'), false, "no glyph stands in for the icon any more");
});

test("the manual session insertion asks the gallery planner first", () => {
	const source = readFileSync(join(ROOT, "src/insert.ts"), "utf8");

	assert.ok(source.includes("sessionInsertTarget("), "the decision has to come from the planner");
	assert.ok(source.includes("planGalleryInsertion("), "an existing callout is the destination");
	assert.ok(source.includes("applyGalleryPlan("), "the plan is applied, not reimplemented");
});

test("the stylesheet sizes and centres the icon of the strip button", () => {
	const css = readFileSync(join(ROOT, "styles.css"), "utf8");
	const start = css.indexOf(".cc-cell-remove {");
	const block = css.slice(start, css.indexOf("}", start));

	assert.ok(start > 0, "the rule is gone");
	assert.ok(css.includes(".cc-cell-remove svg"), "the icon needs its own size");
	assert.ok(block.includes("align-items: center"), "the icon has to be centred");
	assert.equal(block.includes("font-size"), false, "a size for a glyph nobody renders is dead CSS");
	assert.equal(block.includes("line-height"), false, "a line height for a glyph nobody renders is dead CSS");
});
