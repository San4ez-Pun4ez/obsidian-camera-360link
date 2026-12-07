import { test } from "node:test";
import { strict as assert } from "node:assert";
import { JSDOM } from "jsdom";

import {
	decorateGalleryPhotos,
	extractEmbedPath,
	WRAP_CLASS,
	BUTTON_CLASS,
	CHECK_CLASS,
	TOOLBAR_CLASS,
	TOGGLE_CLASS,
	PANEL_CLASS,
	PANEL_DELETE_CLASS,
	type GalleryDeps,
} from "../src/ui/gallery-render";

/**
 * A real DOM, because the two bugs this release fixes were both layout bugs that a
 * string assertion cannot see:
 *
 * 1. the trash button was attached to `img.closest(".internal-embed")` with
 *    `img.parentElement` as the fallback, so three images sharing one paragraph all
 *    resolved to the **same** element and their buttons stacked in one corner;
 * 2. the toolbar was `position: absolute; right: 0` against the callout, which spans
 *    the whole grid, so it landed on the top-right cell — the second photo.
 *
 * JSDOM has no layout, so an overlap cannot be measured in pixels. What *can* be
 * asserted is the structure that makes overlap impossible: the toolbar is a sibling
 * of the grid and outside every card, and each button sits inside a card of its own.
 */

// ---------------------------------------------------------------- environment

interface DomInfo {
	cls?: string;
	text?: string;
	attr?: Record<string, string>;
}

interface ObsidianElement extends Element {
	createEl(tag: string, o?: DomInfo): HTMLElement;
	createDiv(o?: DomInfo): HTMLDivElement;
	createSpan(o?: DomInfo): HTMLSpanElement;
	setText(value: string): void;
	empty(): void;
	addClass(...classes: string[]): void;
	removeClass(...classes: string[]): void;
	setAttr(name: string, value: string): void;
	setCssStyles(styles: Record<string, string>): void;
}

function apply(el: HTMLElement, info?: DomInfo): void {
	if (!info) return;
	if (info.cls) el.className = info.cls;
	if (info.text !== undefined) el.textContent = info.text;
	if (info.attr) {
		for (const name of Object.keys(info.attr)) el.setAttribute(name, info.attr[name]);
	}
}

/**
 * The Obsidian DOM helpers the renderer relies on.
 *
 * They live on `Element.prototype` inside Obsidian, so the test installs the same
 * four methods instead of letting the renderer fall back to `document.createElement`
 * — which the submission gate forbids in `src/`, and which the renderer therefore
 * never calls.
 */
function installHelpers(win: JSDOM["window"]): void {
	const proto = win.Element.prototype as unknown as ObsidianElement;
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
	proto.setCssStyles = function (this: Element, styles: Record<string, string>): void {
		const el = this as HTMLElement;
		for (const name of Object.keys(styles)) el.style.setProperty(name, styles[name]);
	};
}

function makeDom(body: string): { dom: JSDOM; doc: Document } {
	const dom = new JSDOM("<!doctype html><html><body>" + body + "</body></html>");
	installHelpers(dom.window);
	return { dom, doc: dom.window.document };
}

/** the translator: the count is appended so a test can see it reached the label */
const t = (key: string, vars?: Record<string, string | number>): string => {
	if (!vars) return key;
	return key + " " + Object.keys(vars).map((name) => String(vars[name])).join(" ");
};

/** a stand-in for `setIcon`: it leaves a marker the test can look for */
function makeDeps(deleted: string[][]): GalleryDeps {
	return {
		setIcon: (el, icon) => {
			el.setAttribute("data-icon", icon);
		},
		t,
		onDelete: (paths) => deleted.push(paths),
	};
}

/** `<span class="internal-embed" src="…"><img src="…"></span>` */
function embed(path: string): string {
	return (
		'<span class="internal-embed" src="' + path + '">' +
		'<img src="app://local/' + encodeURI(path).replace(/%20/g, "%20") + '" alt="">' +
		"</span>"
	);
}

/** a callout with one paragraph per photo, which is the shape the plugin writes */
function gallery(paragraphs: string[]): string {
	const body = paragraphs.map((inner) => "<p>" + inner + "</p>").join("");
	return (
		'<div class="callout" data-callout="cc-gallery">' +
		'<div class="callout-title">cc gallery</div>' +
		'<div class="callout-content">' + body + "</div>" +
		"</div>"
	);
}

const A = "Camera Captures/PS1/игра №1.jpg";
const B = "Camera Captures/PS1/игра №2.jpg";
const C = "Camera Captures/PS1/игра №3.jpg";

// ---------------------------------------------------------------- one card per photo

test("three photos in three paragraphs get three cards and three buttons", () => {
	const { doc } = makeDom(gallery([embed(A), embed(B), embed(C)]));
	const el = doc.querySelector<HTMLElement>(".callout");
	assert.ok(el);

	decorateGalleryPhotos(el, "note.md", makeDeps([]));

	const cards = Array.from(el.querySelectorAll<HTMLElement>("." + WRAP_CLASS));
	const buttons = Array.from(el.querySelectorAll<HTMLElement>("." + BUTTON_CLASS));

	assert.equal(cards.length, 3, "one card per photo");
	assert.equal(buttons.length, 3, "one delete button per photo");
});

test("each button sits inside the card of its own photo", () => {
	const { doc } = makeDom(gallery([embed(A), embed(B), embed(C)]));
	const el = doc.querySelector<HTMLElement>(".callout");
	decorateGalleryPhotos(el, "note.md", makeDeps([]));

	const paths = Array.from(el.querySelectorAll<HTMLElement>("." + BUTTON_CLASS)).map((button) => {
		const card = button.closest<HTMLElement>("." + WRAP_CLASS);
		assert.ok(card, "every button has a card");
		assert.equal(card.querySelectorAll("img").length, 1, "a card holds exactly one photo");
		assert.equal(card.querySelectorAll("." + BUTTON_CLASS).length, 1, "a card holds exactly one button");
		return card.getAttribute("data-cc-path");
	});

	assert.deepEqual(paths, [A, B, C], "the buttons belong to the first, second and third photo");
});

test("the buttons have three different parents, not one shared corner", () => {
	const { doc } = makeDom(gallery([embed(A), embed(B), embed(C)]));
	const el = doc.querySelector<HTMLElement>(".callout");
	decorateGalleryPhotos(el, "note.md", makeDeps([]));

	const parents = Array.from(el.querySelectorAll<HTMLElement>("." + BUTTON_CLASS)).map(
		(button) => button.parentElement,
	);

	assert.equal(new Set(parents).size, 3, "three buttons must not share one parent");
	for (const parent of parents) assert.ok(parent?.classList.contains(WRAP_CLASS));
});

test("three images inside one paragraph still get a card each", () => {
	// the regression: `img.parentElement` was the same <p> for all three, so all the
	// buttons were appended to it and positioned at the same top-right corner
	const stacked = '<span class="internal-embed" src="' + A + '"><img src="app://local/a.jpg"></span>' +
		'<span class="internal-embed" src="' + B + '"><img src="app://local/b.jpg"></span>' +
		'<span class="internal-embed" src="' + C + '"><img src="app://local/c.jpg"></span>';
	const { doc } = makeDom(gallery([stacked]));
	const el = doc.querySelector<HTMLElement>(".callout");

	decorateGalleryPhotos(el, "note.md", makeDeps([]));

	const cards = Array.from(el.querySelectorAll<HTMLElement>("." + WRAP_CLASS));
	assert.equal(cards.length, 3, "a shared paragraph does not collapse the cards");

	const parents = Array.from(el.querySelectorAll<HTMLElement>("." + BUTTON_CLASS)).map(
		(button) => button.parentElement,
	);
	assert.equal(new Set(parents).size, 3, "each button still has its own parent");
});

test("a re-render does not stack a second button or a card inside a card", () => {
	const { doc } = makeDom(gallery([embed(A), embed(B), embed(C)]));
	const el = doc.querySelector<HTMLElement>(".callout");

	decorateGalleryPhotos(el, "note.md", makeDeps([]));
	decorateGalleryPhotos(el, "note.md", makeDeps([]));

	assert.equal(el.querySelectorAll("." + WRAP_CLASS).length, 3);
	assert.equal(el.querySelectorAll("." + BUTTON_CLASS).length, 3);
	assert.equal(el.querySelectorAll("." + WRAP_CLASS + " ." + WRAP_CLASS).length, 0, "no nested cards");
});

test("a remote image gets no card and no button", () => {
	const remote = '<span class="internal-embed" src="https://example.com/x.jpg"><img src="https://example.com/x.jpg" alt=""></span>';
	const { doc } = makeDom(gallery([remote]));
	const el = doc.querySelector<HTMLElement>(".callout");

	decorateGalleryPhotos(el, "note.md", makeDeps([]));

	assert.equal(el.querySelectorAll("." + BUTTON_CLASS).length, 0, "there is no vault file to delete");
});

// ---------------------------------------------------------------- the toolbar

test("the toolbar is outside the grid and outside every card", () => {
	const { doc } = makeDom(gallery([embed(A), embed(B), embed(C)]));
	const el = doc.querySelector<HTMLElement>(".callout");
	decorateGalleryPhotos(el, "note.md", makeDeps([]));

	const toolbar = el.querySelector<HTMLElement>("." + TOOLBAR_CLASS);
	const content = el.querySelector<HTMLElement>(".callout-content");
	assert.ok(toolbar);
	assert.ok(content);

	assert.equal(content.contains(toolbar), false, "a grid child would be one of the photos");
	assert.equal(toolbar.closest("." + WRAP_CLASS), null, "the toolbar must not live inside a photo card");
	assert.equal(toolbar.parentElement, el, "the toolbar is a sibling of the grid");
});

test("the toolbar comes before the grid, so it takes a row of its own", () => {
	const { doc } = makeDom(gallery([embed(A), embed(B)]));
	const el = doc.querySelector<HTMLElement>(".callout");
	decorateGalleryPhotos(el, "note.md", makeDeps([]));

	const toolbar = el.querySelector<HTMLElement>("." + TOOLBAR_CLASS);
	const content = el.querySelector<HTMLElement>(".callout-content");
	assert.ok(toolbar && content);

	// a preceding sibling cannot be covered by the element that follows it
	const order = Array.from(el.children);
	assert.ok(order.indexOf(toolbar) < order.indexOf(content), "the header row precedes the photos");
});

test("the action bar is a sibling of the grid too, below it", () => {
	const { doc } = makeDom(gallery([embed(A), embed(B)]));
	const el = doc.querySelector<HTMLElement>(".callout");
	decorateGalleryPhotos(el, "note.md", makeDeps([]));

	const panel = el.querySelector<HTMLElement>("." + PANEL_CLASS);
	const content = el.querySelector<HTMLElement>(".callout-content");
	assert.ok(panel && content);

	assert.equal(content.contains(panel), false);
	assert.ok(Array.from(el.children).indexOf(panel) > Array.from(el.children).indexOf(content));
});

// ---------------------------------------------------------------- clicking

test("pressing the trash of the second photo deletes the second photo", () => {
	const deleted: string[][] = [];
	const { doc } = makeDom(gallery([embed(A), embed(B), embed(C)]));
	const el = doc.querySelector<HTMLElement>(".callout");
	decorateGalleryPhotos(el, "note.md", makeDeps(deleted));

	const buttons = Array.from(el.querySelectorAll<HTMLElement>("." + BUTTON_CLASS));
	buttons[1].dispatchEvent(new doc.defaultView!.MouseEvent("click", { bubbles: true, cancelable: true }));

	assert.deepEqual(deleted, [[B]], "the click must name the second photo, not the first");
});

test("the trash click never reaches the embed, so the viewer does not open", () => {
	const deleted: string[][] = [];
	const { doc, dom } = makeDom(gallery([embed(A), embed(B), embed(C)]));
	const el = doc.querySelector<HTMLElement>(".callout");
	decorateGalleryPhotos(el, "note.md", makeDeps(deleted));

	let reachedDocument = 0;
	dom.window.document.addEventListener("click", () => {
		reachedDocument += 1;
	});
	let reachedPointer = 0;
	dom.window.document.addEventListener("pointerdown", () => {
		reachedPointer += 1;
	});

	const button = el.querySelectorAll<HTMLElement>("." + BUTTON_CLASS)[2];
	const press = new dom.window.Event("pointerdown", { bubbles: true, cancelable: true });
	button.dispatchEvent(press);
	const click = new dom.window.MouseEvent("click", { bubbles: true, cancelable: true });
	button.dispatchEvent(click);

	assert.equal(reachedDocument, 0, "the click is stopped at the button");
	assert.equal(reachedPointer, 0, "the press is stopped before the embed starts its gesture");
	assert.equal(press.defaultPrevented, true);
	assert.equal(click.defaultPrevented, true);
	assert.deepEqual(deleted, [[C]]);
});

test("every card carries its own path attribute", () => {
	const { doc } = makeDom(gallery([embed(A), embed(B), embed(C)]));
	const el = doc.querySelector<HTMLElement>(".callout");
	decorateGalleryPhotos(el, "note.md", makeDeps([]));

	const paths = Array.from(el.querySelectorAll<HTMLElement>("." + WRAP_CLASS)).map((card) =>
		card.getAttribute("data-cc-path"),
	);
	assert.deepEqual(paths, [A, B, C]);
});

// ---------------------------------------------------------------- select mode

test("select mode shows the bar, and the bulk button follows the count", () => {
	const deleted: string[][] = [];
	const { doc } = makeDom(gallery([embed(A), embed(B), embed(C)]));
	const el = doc.querySelector<HTMLElement>(".callout");
	decorateGalleryPhotos(el, "note.md", makeDeps(deleted));

	const toggle = el.querySelector<HTMLElement>("." + TOGGLE_CLASS);
	const panel = el.querySelector<HTMLElement>("." + PANEL_CLASS);
	const bulk = el.querySelector<HTMLButtonElement>("." + PANEL_DELETE_CLASS);
	assert.ok(toggle && panel && bulk);

	assert.equal(bulk.disabled, true, "nothing selected yet");

	toggle.dispatchEvent(new doc.defaultView!.MouseEvent("click", { bubbles: true, cancelable: true }));
	assert.equal(el.classList.contains("cc-selecting"), true);
	assert.equal(bulk.disabled, true, "select mode with nothing ticked keeps it disabled");

	const checks = Array.from(el.querySelectorAll<HTMLElement>("." + CHECK_CLASS));
	checks[0].dispatchEvent(new doc.defaultView!.MouseEvent("click", { bubbles: true, cancelable: true }));
	checks[2].dispatchEvent(new doc.defaultView!.MouseEvent("click", { bubbles: true, cancelable: true }));

	assert.equal(bulk.disabled, false, "two photos are selected");
	assert.ok((bulk.textContent ?? "").includes("2"), "the label carries the count: " + bulk.textContent);
	assert.equal(bulk.getAttribute("data-icon"), "trash-2", "the bulk button keeps its icon");

	bulk.dispatchEvent(new doc.defaultView!.MouseEvent("click", { bubbles: true, cancelable: true }));
	assert.deepEqual(deleted, [[A, C]], "both selected photos are removed, and only those");
});

test("both delete buttons carry the trash icon and an accessible name", () => {
	const { doc } = makeDom(gallery([embed(A)]));
	const el = doc.querySelector<HTMLElement>(".callout");
	decorateGalleryPhotos(el, "note.md", makeDeps([]));

	const photo = el.querySelector<HTMLElement>("." + BUTTON_CLASS);
	const bulk = el.querySelector<HTMLElement>("." + PANEL_DELETE_CLASS);
	assert.ok(photo && bulk);

	assert.equal(photo.getAttribute("data-icon"), "trash-2");
	assert.equal(bulk.getAttribute("data-icon"), "trash-2");
	assert.ok((photo.getAttribute("aria-label") ?? "").length > 0);
	assert.ok((bulk.getAttribute("aria-label") ?? "").length > 0);
});

// ---------------------------------------------------------------- path recovery

test("a wikilink width and an anchor are stripped from the recovered path", () => {
	const { doc } = makeDom(
		'<div><span class="internal-embed" src="Camera Captures/a.jpg|400"><img src="app://local/x" alt=""></span></div>',
	);
	const embedEl = doc.querySelector<HTMLElement>(".internal-embed");
	const img = doc.querySelector<HTMLImageElement>("img");
	assert.ok(embedEl && img);

	assert.equal(extractEmbedPath(embedEl, img), "Camera Captures/a.jpg");
});
