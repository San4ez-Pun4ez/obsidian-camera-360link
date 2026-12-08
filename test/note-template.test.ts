import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { JSDOM } from "jsdom";

import {
	ACTIONS_BLOCK,
	FALLBACK_GALLERY_HEADING,
	GALLERY_CALLOUT,
	appendTemplate,
	buildTemplateMarkup,
	missingTemplateParts,
	templateAtCursor,
	templateParts,
} from "../src/note-template";
import {
	TEMPLATE_BUTTON_CLASS,
	TEMPLATE_ICON,
	TEMPLATE_LABEL_CLASS,
	renderTemplateButton,
} from "../src/ui/panel-actions";
import { translate } from "../src/i18n";

/**
 * The insert-template feature has two halves, and both are checkable without Obsidian:
 *
 * 1. the markup, the duplicate detection and the padding around a cursor are pure
 *    text work, so the exact string a note receives can be asserted character by
 *    character;
 * 2. the panel button is built in `panel-actions.ts`, which imports nothing from the
 *    app, so it renders in JSDOM the same way the gallery renderer does.
 *
 * The last tests are guards on the files that cannot be rendered here: they read
 * `CameraView.ts` and `main.ts` and fail if the button or the command is dropped.
 */

const ROOT = process.cwd();

const EN_HEADING = "## Photos";

/** the markup every test below works with */
function markup(): string {
	return buildTemplateMarkup(EN_HEADING);
}

/** a note laid out by an earlier press of the button */
function fullLayout(): string {
	return "# Заголовок\n\n" + markup() + "\n";
}

// ---------------------------------------------------------------- the markup

test("the markup is the action block, a heading and an empty gallery callout", () => {
	const lines = markup().split("\n");

	assert.equal(lines[0], "```" + ACTIONS_BLOCK, "the opening fence carries the block id");
	assert.equal(lines[1], "```", "the closing fence has a line of its own");
	assert.equal(lines[2], "");
	assert.equal(lines[3], EN_HEADING);
	assert.equal(lines[4], "");
	assert.equal(lines[5], GALLERY_CALLOUT);
	assert.equal(lines.length, 6, "nothing else belongs in the template");
});

test("the fence is closed on its own line, never inline", () => {
	// 0.8.4 emitted ```camera-actions``` on one line, which CommonMark reads as an
	// unclosed fence: everything below it became code, callout and photos included
	assert.equal(markup().includes("```" + ACTIONS_BLOCK + "```"), false);
	assert.equal(markup().includes("```" + ACTIONS_BLOCK + "\n```"), true);
});

test("the callout is empty, so the first photo has somewhere to land", () => {
	const lines = markup().split("\n");
	assert.equal(lines[lines.length - 1], GALLERY_CALLOUT);
	assert.equal(/!\[\[/.test(markup()), false, "the template must not carry a photo link");
});

test("the heading is whatever the settings resolve to", () => {
	assert.ok(buildTemplateMarkup("## 📸 Галерея").includes("## 📸 Галерея"));
	assert.equal(buildTemplateMarkup("## Gallery\n\n"), buildTemplateMarkup("## Gallery"), "trailing gaps");
});

test("an empty heading falls back instead of leaving a blank line", () => {
	const text = buildTemplateMarkup("   ");
	assert.ok(text.includes(FALLBACK_GALLERY_HEADING));
	assert.equal(/\n\n\n/.test(text), false, "no empty heading, no doubled blank line");
});

test("the markup carries no note title", () => {
	// it is inserted into a note that already exists, where a top-level heading in
	// the middle of the body would be noise
	assert.equal(/^#\s/.test(markup()), false);
});

// ---------------------------------------------------------------- duplicate detection

test("a note that already has both halves is recognised as complete", () => {
	const present = templateParts(fullLayout());
	assert.deepEqual(present, { actions: true, gallery: true });
	assert.deepEqual(missingTemplateParts(fullLayout()), { actions: false, gallery: false });
});

test("an empty note is missing both halves", () => {
	assert.deepEqual(templateParts(""), { actions: false, gallery: false });
	assert.deepEqual(missingTemplateParts("# Заметка\n\nпросто текст"), { actions: true, gallery: true });
});

test("a note with only the gallery is missing only the button block", () => {
	const note = "## 📸 Фотографии\n\n> [!cc-gallery]\n";
	assert.deepEqual(missingTemplateParts(note), { actions: true, gallery: false });
});

test("a note with only the button block is missing only the gallery", () => {
	const note = "```" + ACTIONS_BLOCK + "\n```\n";
	assert.deepEqual(missingTemplateParts(note), { actions: false, gallery: true });
});

test("the detection is not fooled by prose, a foreign callout or a longer fence", () => {
	assert.deepEqual(missingTemplateParts("Рассказ про ```camera-actions``` в тексте"), {
		actions: true,
		gallery: true,
	});
	assert.deepEqual(missingTemplateParts("> [!note] обычная заметка"), { actions: true, gallery: true });
	assert.deepEqual(missingTemplateParts("````camera-actions\n````\n"), {
		actions: false,
		gallery: true,
	});
});

test("a registry keeps the template inside it, however it is indented", () => {
	assert.deepEqual(missingTemplateParts("## G\n\n   > [!cc-gallery]"), { actions: true, gallery: false });
	assert.deepEqual(missingTemplateParts("## G\n\n> [!Cc-Gallery]"), { actions: true, gallery: false });
});

test("only the missing half is written", () => {
	const galleryOnly = buildTemplateMarkup(EN_HEADING, { actions: false, gallery: true });
	assert.equal(galleryOnly.startsWith(EN_HEADING), true, "no second button block");
	assert.equal(galleryOnly.includes(ACTIONS_BLOCK), false);
	assert.ok(galleryOnly.endsWith(GALLERY_CALLOUT));

	const actionsOnly = buildTemplateMarkup(EN_HEADING, { actions: true, gallery: false });
	assert.equal(actionsOnly.includes(GALLERY_CALLOUT), false, "no second gallery");
	assert.equal(actionsOnly, "```" + ACTIONS_BLOCK + "\n```");
});

test("pressing the button twice does not produce a second gallery", () => {
	// simulated the way the plugin does it: read, detect, write what is missing
	const first = templateAtCursor("# Заметка", "# Заметка".length, markup());
	const note = "# Заметка" + first;
	const missing = missingTemplateParts(note);

	assert.deepEqual(missing, { actions: false, gallery: false });
	assert.equal(note.split(GALLERY_CALLOUT).length - 1, 1, "exactly one callout");
	assert.equal(note.split("```" + ACTIONS_BLOCK).length - 1, 1, "exactly one button block");
});

test("a note with a gallery gains only the buttons, so the photos keep one home", () => {
	const note = "## 📸 Фотографии\n\n> [!cc-gallery]\n";
	const markupOnly = buildTemplateMarkup(EN_HEADING, missingTemplateParts(note));
	const result = appendTemplate(note, markupOnly);

	assert.equal(result.split(GALLERY_CALLOUT).length - 1, 1, "one callout only");
	assert.equal(result.includes("```" + ACTIONS_BLOCK), true, "the button block was added");
});

// ---------------------------------------------------------------- cursor padding

test("a cursor at the end of a line gets a blank line before the block", () => {
	const note = "# Заголовок";
	const inserted = templateAtCursor(note, note.length, markup());

	assert.ok(inserted.startsWith("\n\n```" + ACTIONS_BLOCK));
	assert.ok(inserted.endsWith(GALLERY_CALLOUT + "\n"), "the note has to end with a newline");
	assert.equal((note + inserted).includes("# Заголовок\n\n```"), true, "the fence is not glued to the line");
});

test("an empty note receives the markup without leading blank lines", () => {
	const inserted = templateAtCursor("", 0, markup());

	assert.ok(inserted.startsWith("```" + ACTIONS_BLOCK), "no leading blank line");
	assert.ok(inserted.endsWith("\n"));
});

test("a cursor in front of existing text keeps a blank line between them", () => {
	const note = "старый текст";
	const inserted = templateAtCursor(note, 0, markup());

	assert.ok(inserted.endsWith("\n\n"));
	assert.equal((inserted + note).includes(GALLERY_CALLOUT + "\n\nстарый текст"), true);
});

test("a blank line that is already there is never doubled", () => {
	const note = "первый абзац\n\nвторой абзац";
	const offset = "первый абзац\n".length;
	const inserted = templateAtCursor(note, offset, markup());
	const result = note.slice(0, offset) + inserted + note.slice(offset);

	assert.equal(/\n{3,}/.test(result), false, "no run of three newlines anywhere:\n" + result);
	assert.equal(result.includes("первый абзац\n\n```" + ACTIONS_BLOCK), true);
	assert.equal(result.includes(GALLERY_CALLOUT + "\n\nвторой абзац"), true);
});

test("a note that already ends with a blank line gains nothing extra", () => {
	const note = "# Заголовок\n\n";
	const inserted = templateAtCursor(note, note.length, markup());

	assert.ok(inserted.startsWith("```" + ACTIONS_BLOCK));
});

test("a stale cursor offset is clamped instead of corrupting the note", () => {
	const note = "короткая заметка";

	for (const offset of [-100, -1, NaN, Infinity, -Infinity, note.length + 500]) {
		const inserted = templateAtCursor(note, offset, markup());
		assert.ok(inserted.includes("```" + ACTIONS_BLOCK), "offset " + String(offset) + " lost the block");
	}
	assert.equal(templateAtCursor(note, note.length + 500, markup()), templateAtCursor(note, note.length, markup()));
});

test("a fractional offset lands on a whole character", () => {
	const note = "абвгде";
	const inserted = templateAtCursor(note, 3.75, markup());
	assert.equal(inserted, templateAtCursor(note, 3, markup()));
});

test("inserting twice keeps the gaps exact", () => {
	const note = "абзац";
	const once = note + templateAtCursor(note, note.length, markup());
	const twice = once + templateAtCursor(once, once.length, markup());

	assert.equal(/\n{3,}/.test(twice), false, "two blocks do not draw three newlines:\n" + twice);
});

// ---------------------------------------------------------------- appending

test("a file note receives the markup after one blank line", () => {
	const note = "# Заголовок\n\n> какая-то цитата";
	const result = appendTemplate(note, markup());

	assert.ok(result.startsWith(note));
	assert.ok(result.includes("> какая-то цитата\n\n```" + ACTIONS_BLOCK));
	assert.ok(result.endsWith(GALLERY_CALLOUT + "\n"));
});

test("trailing blank lines of the note are normalised, not accumulated", () => {
	const tidy = appendTemplate("# Заголовок", markup());
	const messy = appendTemplate("# Заголовок\n\n\n\n", markup());

	assert.equal(messy, tidy);
});

test("an empty note receives the markup alone", () => {
	assert.equal(appendTemplate("", markup()), markup() + "\n");
	assert.equal(appendTemplate("\n\n", markup()), markup() + "\n");
});

test("appending twice leaves exactly one blank line between the copies", () => {
	const result = appendTemplate(appendTemplate("абзац", markup()), markup());
	assert.equal(/\n{3,}/.test(result), false, result);
});

// ---------------------------------------------------------------- the panel button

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

/** the DOM helpers Obsidian puts on `Element.prototype`, as the app provides them */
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
	const dom = new JSDOM("<!doctype html><html><body><div id='row'></div></body></html>");
	installHelpers(dom.window);
	return { doc: dom.window.document, win: dom.window };
}

/** a translator stub: the key itself comes back, so a test can see which key was used */
const t = (key: string): string => key;

interface Stub {
	/** the icon names setIcon was asked for */
	icons: string[];
	/** how many times the button asked to insert */
	clicks: number;
}

function deps(stub: Stub): {
	setIcon: (el: HTMLElement, icon: string) => void;
	t: (key: string) => string;
	onInsert: () => void;
} {
	return {
		setIcon: (el, icon) => {
			stub.icons.push(icon);
			el.setAttribute("data-icon", icon);
		},
		t,
		onInsert: () => {
			stub.clicks += 1;
		},
	};
}

test("the button lands in the action row next to the buttons already there", () => {
	const { doc } = makeDom();
	const row = doc.querySelector("#row") as HTMLElement;
	row.createEl("button", { text: "Take photo" });
	row.createEl("button", { text: "Insert into note" });

	const button = renderTemplateButton(row, deps({ icons: [], clicks: 0 }));

	assert.equal(row.children.length, 3, "the row keeps its own buttons and gains one");
	assert.equal(row.lastElementChild, button, "the template button comes last");
	assert.equal(button.classList.contains(TEMPLATE_BUTTON_CLASS), true);
});

test("the button carries the Lucide icon Obsidian ships", () => {
	const stub: Stub = { icons: [], clicks: 0 };
	const { doc } = makeDom();
	const row = doc.querySelector("#row") as HTMLElement;

	renderTemplateButton(row, deps(stub));

	assert.deepEqual(stub.icons, [TEMPLATE_ICON]);
	const button = row.querySelector("button") as HTMLElement;
	assert.equal(button.getAttribute("data-icon"), "layout-template");
});

test("the label lives in a child span, so the icon is never wiped", () => {
	const { doc } = makeDom();
	const row = doc.querySelector("#row") as HTMLElement;

	const button = renderTemplateButton(row, deps({ icons: [], clicks: 0 }));
	const label = button.querySelector("." + TEMPLATE_LABEL_CLASS);

	assert.ok(label, "the label has its own element");
	assert.equal(label ? label.textContent : "", "panel.insertTemplate");
	assert.equal(button.getAttribute("data-icon"), TEMPLATE_ICON, "setIcon is not overwritten by the text");
	assert.equal(button.textContent, "panel.insertTemplate", "the button text is the label only");
});

test("the button has both a tooltip and an accessible name", () => {
	const { doc } = makeDom();
	const row = doc.querySelector("#row") as HTMLElement;

	const button = renderTemplateButton(row, deps({ icons: [], clicks: 0 }));

	assert.equal(button.getAttribute("title"), "panel.insertTemplateTooltip");
	assert.equal(button.getAttribute("aria-label"), "panel.insertTemplateTooltip");
});

test("a click runs the insertion exactly once", () => {
	const stub: Stub = { icons: [], clicks: 0 };
	const { doc, win } = makeDom();
	const row = doc.querySelector("#row") as HTMLElement;

	const button = renderTemplateButton(row, deps(stub));
	button.dispatchEvent(new win.MouseEvent("click", { bubbles: true, cancelable: true }));

	assert.equal(stub.clicks, 1);
});

// ---------------------------------------------------------------- guards on the files JSDOM cannot load

test("the panel builds the template button inside its action row", () => {
	const source = readFileSync(join(ROOT, "src/ui/CameraView.ts"), "utf8");

	assert.ok(source.includes("renderTemplateButton(actions, {"), "the button belongs to the cc-actions row");
	assert.ok(source.includes("setIcon,"), "the real setIcon is passed in, not a fake");
	assert.ok(source.includes("this.plugin.insertTemplateNow()"), "the button runs the plugin action");
});

test("the same action is registered as a command for a hotkey", () => {
	const source = readFileSync(join(ROOT, "src/main.ts"), "utf8");

	assert.ok(source.includes('id: "insert-template"'), "the command id is missing");
	assert.ok(source.includes("insertNoteTemplate("), "the command does not reach the insertion");
	assert.ok(source.includes("notice.noActiveNote"), "a missing note has to be reported");
	assert.ok(source.includes("notice.templateExists"), "a duplicate has to be reported, not written");
});

test("the insertion writes through the editor or through the note file", () => {
	const source = readFileSync(join(ROOT, "src/template-insert.ts"), "utf8");

	assert.ok(source.includes("replaceSelection("), "a live editor inserts at the cursor");
	assert.ok(source.includes("vault.process("), "reading view writes the file instead");
	assert.ok(source.includes("missingTemplateParts("), "the note is read before anything is written");
});

test("the downloadable template carries the same block and callout", () => {
	const file = readFileSync(join(ROOT, "templates/camera-note-template.md"), "utf8");

	assert.ok(file.includes("```" + ACTIONS_BLOCK), "the template file has no action block");
	assert.ok(file.includes(GALLERY_CALLOUT), "the template file has no gallery callout");
	assert.equal(file.includes("```" + ACTIONS_BLOCK + "```"), false, "the fence is closed on its own line");
});

test("both interfaces name the button, the command and the notices", () => {
	const keys = [
		"panel.insertTemplate",
		"panel.insertTemplateTooltip",
		"cmd.insertTemplate",
		"notice.templateInserted",
		"notice.templateExists",
	];

	for (const lang of ["en", "ru"] as const) {
		for (const key of keys) {
			assert.notEqual(translate(lang, key), key, lang + " has no string for " + key);
		}
	}
});
