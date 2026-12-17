import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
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
	PANEL_CLEAR_CLASS,
	type GalleryDeps,
} from "../src/ui/gallery-render";
import { ACTIONS_ROW_CLASS, renderActionsBlock } from "../src/ui/actions-block";
import { POINTER_GUARD_ATTR, guardPointer } from "../src/ui/pointer-guard";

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

/**
 * The Obsidian DOM helpers the renderer relies on.
 *
 * Declared standalone rather than as `Element & {…}`: the ambient `createEl` that
 * `obsidian.d.ts` augments `Element` with is generic over tag names, and an
 * interface that extends `Element` cannot narrow it without collapsing every tag to
 * `never`.
 */
interface DomHelpers {
	createEl(this: Element, tag: string, info?: DomInfo): HTMLElement;
	createDiv(this: Element, info?: DomInfo): HTMLDivElement;
	createSpan(this: Element, info?: DomInfo): HTMLSpanElement;
	setText(this: Element, value: string): void;
	empty(this: Element): void;
	addClass(this: Element, ...classes: string[]): void;
	removeClass(this: Element, ...classes: string[]): void;
	setAttr(this: Element, name: string, value: string): void;
	setCssStyles(this: Element, styles: Record<string, string>): void;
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
 * Installs the helpers Obsidian puts on `Element.prototype`.
 *
 * They are installed instead of letting the renderer fall back to
 * `document.createElement`, which the submission gate forbids in `src/` — so the
 * renderer never calls it, and the test has to provide the same surface the app does.
 */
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
	proto.setCssStyles = function (this: Element, styles: Record<string, string>): void {
		const el = this as HTMLElement;
		for (const name of Object.keys(styles)) el.style.setProperty(name, styles[name]);
	};
}

interface Fixture {
	doc: Document;
	win: JSDOM["window"];
}

function makeDom(body: string): Fixture {
	const dom = new JSDOM("<!doctype html><html><body>" + body + "</body></html>");
	installHelpers(dom.window);
	return { doc: dom.window.document, win: dom.window };
}

/**
 * `querySelector` that fails the test instead of returning null.
 *
 * `assert.ok` is not an assertion function in this TypeScript configuration, so the
 * narrowing is spelled out: a missing fixture element is a broken test, and it should
 * say so rather than throw a `null` dereference three lines later.
 */
function must<T extends Element>(root: ParentNode, selector: string): T {
	const found = root.querySelector<T>(selector);
	if (!found) throw new Error("the fixture has no " + selector);
	return found;
}

/** the translator: the variables are appended, so a test can see them in the label */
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
	return '<span class="internal-embed" src="' + path + '"><img src="app://local/x.jpg" alt=""></span>';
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
	const el = must<HTMLElement>(doc, ".callout");

	decorateGalleryPhotos(el, "note.md", makeDeps([]));

	assert.equal(el.querySelectorAll("." + WRAP_CLASS).length, 3, "one card per photo");
	assert.equal(el.querySelectorAll("." + BUTTON_CLASS).length, 3, "one delete button per photo");
});

test("each button sits inside the card of its own photo", () => {
	const { doc } = makeDom(gallery([embed(A), embed(B), embed(C)]));
	const el = must<HTMLElement>(doc, ".callout");
	decorateGalleryPhotos(el, "note.md", makeDeps([]));

	const paths = Array.from(el.querySelectorAll<HTMLElement>("." + BUTTON_CLASS)).map((button) => {
		const card = button.closest<HTMLElement>("." + WRAP_CLASS);
		assert.ok(card, "every button has a card");
		const inside = card as HTMLElement;
		assert.equal(inside.querySelectorAll("img").length, 1, "a card holds exactly one photo");
		assert.equal(inside.querySelectorAll("." + BUTTON_CLASS).length, 1, "a card holds one button");
		return inside.getAttribute("data-cc-path");
	});

	assert.deepEqual(paths, [A, B, C], "the buttons belong to the first, second and third photo");
});

test("the buttons have three different parents, not one shared corner", () => {
	const { doc } = makeDom(gallery([embed(A), embed(B), embed(C)]));
	const el = must<HTMLElement>(doc, ".callout");
	decorateGalleryPhotos(el, "note.md", makeDeps([]));

	const parents = Array.from(el.querySelectorAll<HTMLElement>("." + BUTTON_CLASS)).map(
		(button) => button.parentElement,
	);

	assert.equal(new Set(parents).size, 3, "three buttons must not share one parent");
	for (const parent of parents) {
		assert.ok(parent && parent.classList.contains(WRAP_CLASS), "each button lives in a card");
	}
});

test("three images inside one paragraph still get a card each", () => {
	// the regression: `img.parentElement` was the same <p> for all three, so all the
	// buttons were appended to it and positioned at the same top-right corner
	const stacked =
		'<span class="internal-embed" src="' + A + '"><img src="app://local/a.jpg" alt=""></span>' +
		'<span class="internal-embed" src="' + B + '"><img src="app://local/b.jpg" alt=""></span>' +
		'<span class="internal-embed" src="' + C + '"><img src="app://local/c.jpg" alt=""></span>';
	const { doc } = makeDom(gallery([stacked]));
	const el = must<HTMLElement>(doc, ".callout");

	decorateGalleryPhotos(el, "note.md", makeDeps([]));

	assert.equal(el.querySelectorAll("." + WRAP_CLASS).length, 3, "a shared paragraph does not collapse them");

	const parents = Array.from(el.querySelectorAll<HTMLElement>("." + BUTTON_CLASS)).map(
		(button) => button.parentElement,
	);
	assert.equal(new Set(parents).size, 3, "each button still has its own parent");
});

test("a re-render does not stack a second button or a card inside a card", () => {
	const { doc } = makeDom(gallery([embed(A), embed(B), embed(C)]));
	const el = must<HTMLElement>(doc, ".callout");

	decorateGalleryPhotos(el, "note.md", makeDeps([]));
	decorateGalleryPhotos(el, "note.md", makeDeps([]));

	assert.equal(el.querySelectorAll("." + WRAP_CLASS).length, 3);
	assert.equal(el.querySelectorAll("." + BUTTON_CLASS).length, 3);
	assert.equal(el.querySelectorAll("." + WRAP_CLASS + " ." + WRAP_CLASS).length, 0, "no nested cards");
});

test("a remote image gets no card and no button", () => {
	const remote =
		'<span class="internal-embed" src="https://example.com/x.jpg">' +
		'<img src="https://example.com/x.jpg" alt=""></span>';
	const { doc } = makeDom(gallery([remote]));
	const el = must<HTMLElement>(doc, ".callout");

	decorateGalleryPhotos(el, "note.md", makeDeps([]));

	assert.equal(el.querySelectorAll("." + BUTTON_CLASS).length, 0, "there is no vault file to delete");
});

// ---------------------------------------------------------------- the toolbar

test("the toolbar is outside the grid and outside every card", () => {
	const { doc } = makeDom(gallery([embed(A), embed(B), embed(C)]));
	const el = must<HTMLElement>(doc, ".callout");
	decorateGalleryPhotos(el, "note.md", makeDeps([]));

	const toolbar = must<HTMLElement>(el, "." + TOOLBAR_CLASS);
	const content = must<HTMLElement>(el, ".callout-content");

	assert.equal(content.contains(toolbar), false, "a grid child would be one of the photos");
	assert.equal(toolbar.closest("." + WRAP_CLASS), null, "the toolbar must not live inside a photo card");
	assert.equal(toolbar.parentElement, el, "the toolbar is a sibling of the grid");
});

test("the toolbar comes before the grid, so it takes a row of its own", () => {
	const { doc } = makeDom(gallery([embed(A), embed(B)]));
	const el = must<HTMLElement>(doc, ".callout");
	decorateGalleryPhotos(el, "note.md", makeDeps([]));

	const toolbar = must<HTMLElement>(el, "." + TOOLBAR_CLASS);
	const content = must<HTMLElement>(el, ".callout-content");
	const order = Array.from(el.children);

	assert.ok(order.indexOf(toolbar) < order.indexOf(content), "the header row precedes the photos");
});

test("the action bar is a sibling of the grid too, below it", () => {
	const { doc } = makeDom(gallery([embed(A), embed(B)]));
	const el = must<HTMLElement>(doc, ".callout");
	decorateGalleryPhotos(el, "note.md", makeDeps([]));

	const panel = must<HTMLElement>(el, "." + PANEL_CLASS);
	const content = must<HTMLElement>(el, ".callout-content");
	const order = Array.from(el.children);

	assert.equal(content.contains(panel), false);
	assert.ok(order.indexOf(panel) > order.indexOf(content));
});

// ---------------------------------------------------------------- clicking

test("pressing the trash of the second photo deletes the second photo", () => {
	const deleted: string[][] = [];
	const { doc, win } = makeDom(gallery([embed(A), embed(B), embed(C)]));
	const el = must<HTMLElement>(doc, ".callout");
	decorateGalleryPhotos(el, "note.md", makeDeps(deleted));

	const buttons = Array.from(el.querySelectorAll<HTMLElement>("." + BUTTON_CLASS));
	buttons[1].dispatchEvent(new win.MouseEvent("click", { bubbles: true, cancelable: true }));

	assert.deepEqual(deleted, [[B]], "the click must name the second photo, not the first");
});

test("the trash click never reaches the embed, so the viewer does not open", () => {
	const deleted: string[][] = [];
	const { doc, win } = makeDom(gallery([embed(A), embed(B), embed(C)]));
	const el = must<HTMLElement>(doc, ".callout");
	decorateGalleryPhotos(el, "note.md", makeDeps(deleted));

	let reachedDocument = 0;
	doc.addEventListener("click", () => {
		reachedDocument += 1;
	});
	let reachedPointer = 0;
	doc.addEventListener("pointerdown", () => {
		reachedPointer += 1;
	});

	const button = el.querySelectorAll<HTMLElement>("." + BUTTON_CLASS)[2];
	const press = new win.Event("pointerdown", { bubbles: true, cancelable: true });
	button.dispatchEvent(press);
	const click = new win.MouseEvent("click", { bubbles: true, cancelable: true });
	button.dispatchEvent(click);

	assert.equal(reachedDocument, 0, "the click is stopped at the button");
	assert.equal(reachedPointer, 0, "the press is stopped before the embed starts its gesture");
	assert.equal(press.defaultPrevented, true);
	assert.equal(click.defaultPrevented, true);
	assert.deepEqual(deleted, [[C]]);
});

test("every card carries its own path attribute", () => {
	const { doc } = makeDom(gallery([embed(A), embed(B), embed(C)]));
	const el = must<HTMLElement>(doc, ".callout");
	decorateGalleryPhotos(el, "note.md", makeDeps([]));

	const paths = Array.from(el.querySelectorAll<HTMLElement>("." + WRAP_CLASS)).map((card) =>
		card.getAttribute("data-cc-path"),
	);
	assert.deepEqual(paths, [A, B, C]);
});

// ---------------------------------------------------------------- select mode

test("select mode shows the bar, and the bulk button follows the count", () => {
	const deleted: string[][] = [];
	const { doc, win } = makeDom(gallery([embed(A), embed(B), embed(C)]));
	const el = must<HTMLElement>(doc, ".callout");
	decorateGalleryPhotos(el, "note.md", makeDeps(deleted));

	const toggle = must<HTMLElement>(el, "." + TOGGLE_CLASS);
	const bulk = must<HTMLButtonElement>(el, "." + PANEL_DELETE_CLASS);

	assert.equal(bulk.disabled, true, "nothing selected yet");

	toggle.dispatchEvent(new win.MouseEvent("click", { bubbles: true, cancelable: true }));
	assert.equal(el.classList.contains("cc-selecting"), true);
	assert.equal(bulk.disabled, true, "select mode with nothing ticked keeps it disabled");

	const checks = Array.from(el.querySelectorAll<HTMLElement>("." + CHECK_CLASS));
	checks[0].dispatchEvent(new win.MouseEvent("click", { bubbles: true, cancelable: true }));
	checks[2].dispatchEvent(new win.MouseEvent("click", { bubbles: true, cancelable: true }));

	assert.equal(bulk.disabled, false, "two photos are selected");
	assert.ok((bulk.textContent ?? "").includes("2"), "the label carries the count: " + bulk.textContent);
	assert.equal(bulk.getAttribute("data-icon"), "trash-2", "the bulk button keeps its icon");

	bulk.dispatchEvent(new win.MouseEvent("click", { bubbles: true, cancelable: true }));
	assert.deepEqual(deleted, [[A, C]], "both selected photos are removed, and only those");
});

test("both delete buttons carry the trash icon and an accessible name", () => {
	const { doc } = makeDom(gallery([embed(A)]));
	const el = must<HTMLElement>(doc, ".callout");
	decorateGalleryPhotos(el, "note.md", makeDeps([]));

	const photo = must<HTMLElement>(el, "." + BUTTON_CLASS);
	const bulk = must<HTMLElement>(el, "." + PANEL_DELETE_CLASS);

	assert.equal(photo.getAttribute("data-icon"), "trash-2");
	assert.equal(bulk.getAttribute("data-icon"), "trash-2");
	assert.ok((photo.getAttribute("aria-label") ?? "").length > 0);
	assert.ok((bulk.getAttribute("aria-label") ?? "").length > 0);
});

// ---------------------------------------------------------------- the editor guard

/**
 * In Live Preview a rendered note is a CodeMirror widget: an unguarded `mousedown`
 * puts the caret into the block and the editor re-renders it, so the click never
 * reaches the button. JSDOM has no editor, which is why these two tests assert the
 * guard itself: every press on a gallery control has to be cancelled at the
 * control and must not bubble to the document.
 */
function countPresses(doc: Document): { reached: () => number } {
	let reached = 0;
	for (const type of ["pointerdown", "mousedown", "click"]) {
		doc.addEventListener(type, () => {
			reached += 1;
		});
	}
	return { reached: () => reached };
}

test("the select toggle cancels the press, so the editor cannot swallow the click", () => {
	const { doc, win } = makeDom(gallery([embed(A), embed(B), embed(C)]));
	const el = must<HTMLElement>(doc, ".callout");
	// a note path of its own: the selection state lives in a module map and the
	// earlier select mode test leaves its note in select mode
	decorateGalleryPhotos(el, "note-guard.md", makeDeps([]));

	const presses = countPresses(doc);
	const toggle = must<HTMLElement>(el, "." + TOGGLE_CLASS);

	const down = new win.Event("pointerdown", { bubbles: true, cancelable: true });
	toggle.dispatchEvent(down);
	const press = new win.MouseEvent("mousedown", { bubbles: true, cancelable: true });
	toggle.dispatchEvent(press);
	const click = new win.MouseEvent("click", { bubbles: true, cancelable: true });
	toggle.dispatchEvent(click);

	assert.equal(down.defaultPrevented, true, "pointerdown is cancelled at the toggle");
	assert.equal(press.defaultPrevented, true, "mousedown is cancelled, or the editor takes the caret");
	assert.equal(click.defaultPrevented, true, "the click is stopped as well");
	assert.equal(presses.reached(), 0, "no part of the press reaches the document");
	assert.equal(el.classList.contains("cc-selecting"), true, "select mode is on after the guard");
});

test("the selection bar cancels the press on its buttons and on the bar itself", () => {
	const deleted: string[][] = [];
	const { doc, win } = makeDom(gallery([embed(A), embed(B)]));
	const el = must<HTMLElement>(doc, ".callout");
	decorateGalleryPhotos(el, "note-guard-bar.md", makeDeps(deleted));

	const presses = countPresses(doc);
	const toggle = must<HTMLElement>(el, "." + TOGGLE_CLASS);
	toggle.dispatchEvent(new win.MouseEvent("click", { bubbles: true, cancelable: true }));

	const targets: HTMLElement[] = [
		must<HTMLElement>(el, "." + PANEL_CLASS),
		must<HTMLElement>(el, "." + PANEL_DELETE_CLASS),
		must<HTMLElement>(el, "." + PANEL_CLEAR_CLASS),
	];

	for (const target of targets) {
		for (const type of ["pointerdown", "mousedown"]) {
			const evt =
				type === "pointerdown"
					? new win.Event(type, { bubbles: true, cancelable: true })
					: new win.MouseEvent(type, { bubbles: true, cancelable: true });
			target.dispatchEvent(evt);
			assert.equal(evt.defaultPrevented, true, type + " is cancelled on " + target.className);
		}
	}

	assert.equal(presses.reached(), 0, "no press of the selection bar reaches the document");
});

// ---------------------------------------------------------------- the shared guard (0.8.18)

test("the toolbar cancels a press on the empty space next to the toggle", () => {
	const { doc, win } = makeDom(gallery([embed(A), embed(B)]));
	const el = must<HTMLElement>(doc, ".callout");
	decorateGalleryPhotos(el, "note-guard-toolbar.md", makeDeps([]));

	const presses = countPresses(doc);
	const toolbar = must<HTMLElement>(el, "." + TOOLBAR_CLASS);

	const down = new win.Event("pointerdown", { bubbles: true, cancelable: true });
	toolbar.dispatchEvent(down);
	const press = new win.MouseEvent("mousedown", { bubbles: true, cancelable: true });
	toolbar.dispatchEvent(press);

	assert.equal(down.defaultPrevented, true);
	assert.equal(press.defaultPrevented, true);
	assert.equal(presses.reached(), 0, "the strip of toolbar background must not reach the editor either");
});

test("the body of a card is guarded only while select mode is on", () => {
	const { doc, win } = makeDom(gallery([embed(A), embed(B), embed(C)]));
	const el = must<HTMLElement>(doc, ".callout");
	decorateGalleryPhotos(el, "note-guard-card.md", makeDeps([]));

	const cards = Array.from(el.querySelectorAll<HTMLElement>("." + WRAP_CLASS));
	const card = cards[1];

	// outside select mode the press must keep working: it opens the viewer
	const idle = new win.MouseEvent("mousedown", { bubbles: true, cancelable: true });
	card.dispatchEvent(idle);
	assert.equal(idle.defaultPrevented, false, "a photo stays clickable when nothing is being selected");

	const toggle = must<HTMLElement>(el, "." + TOGGLE_CLASS);
	toggle.dispatchEvent(new win.MouseEvent("click", { bubbles: true, cancelable: true }));

	const presses = countPresses(doc);
	const press = new win.MouseEvent("mousedown", { bubbles: true, cancelable: true });
	card.dispatchEvent(press);
	assert.equal(press.defaultPrevented, true, "in select mode the press must not reach the editor");

	const click = new win.MouseEvent("click", { bubbles: true, cancelable: true });
	card.dispatchEvent(click);
	assert.equal(click.defaultPrevented, true);
	assert.equal(presses.reached(), 0);
	assert.equal(card.classList.contains("is-selected"), true, "the press ticks the photo instead");
});

test("the guard is installed once per element", () => {
	const { doc } = makeDom("<div id=\"host\"></div>");
	const host = must<HTMLElement>(doc, "#host");

	guardPointer(host);
	guardPointer(host);

	assert.equal(host.getAttribute(POINTER_GUARD_ATTR), "1");
});

test("the camera-actions buttons cancel the press and still run their handlers", () => {
	const { doc, win } = makeDom("<div id=\"host\"></div>");
	const host = must<HTMLElement>(doc, "#host");

	let quickCalls = 0;
	let setupCalls = 0;
	const handle = renderActionsBlock(host, {
		t: (key) => key,
		onQuickCapture: () => {
			quickCalls += 1;
		},
		onCameraSetup: () => {
			setupCalls += 1;
		},
	});

	assert.ok(handle.row.classList.contains(ACTIONS_ROW_CLASS));
	assert.equal(handle.row.querySelectorAll("button").length, 2, "quick capture and camera setup");
	assert.equal(handle.quick.getAttribute(POINTER_GUARD_ATTR), "1");
	assert.equal(handle.setup.getAttribute(POINTER_GUARD_ATTR), "1");

	const presses = countPresses(doc);
	for (const button of [handle.quick, handle.setup]) {
		const down = new win.Event("pointerdown", { bubbles: true, cancelable: true });
		button.dispatchEvent(down);
		const press = new win.MouseEvent("mousedown", { bubbles: true, cancelable: true });
		button.dispatchEvent(press);
		const click = new win.MouseEvent("click", { bubbles: true, cancelable: true });
		button.dispatchEvent(click);

		assert.equal(down.defaultPrevented, true, "pointerdown is cancelled at " + button.textContent);
		assert.equal(press.defaultPrevented, true, "mousedown is cancelled at " + button.textContent);
		assert.equal(click.defaultPrevented, true, "the click is stopped at " + button.textContent);
	}

	assert.equal(presses.reached(), 0, "no part of the press reaches the document");
	assert.equal(quickCalls, 1, "the guarded click still runs the quick capture handler");
	assert.equal(setupCalls, 1, "and the camera setup handler");
});

test("the plugin renders the actions block through the guarded module", () => {
	const main = readFileSync(join(process.cwd(), "src/main.ts"), "utf8");

	assert.ok(main.includes("renderActionsBlock as renderActionsMarkup"), "the shared renderer is imported");
	assert.ok(main.includes("onQuickCapture:"), "the quick capture work is passed in");
	assert.ok(main.includes("onCameraSetup:"), "the panel work is passed in");
	assert.equal(
		/main\.ts/.test(main) && main.includes('row.createEl("button"'),
		false,
		"the buttons must not be built in main.ts any more",
	);
});

test("the gallery renderer has no guard of its own left", () => {
	const source = readFileSync(join(process.cwd(), "src/ui/gallery-render.ts"), "utf8");

	assert.ok(source.includes('from "./pointer-guard"'), "the shared guard is imported");
	assert.equal(source.includes("function guardPointer"), false, "the local copy is gone");
	assert.ok(source.includes("guardPointerWhile(card"), "the card press is guarded in select mode");
});

// ---------------------------------------------------------------- path recovery

test("a wikilink width and an anchor are stripped from the recovered path", () => {
	const { doc } = makeDom(
		'<div><span class="internal-embed" src="Camera Captures/a.jpg|400">' +
			'<img src="app://local/x" alt=""></span></div>',
	);
	const embedEl = must<HTMLElement>(doc, ".internal-embed");
	const img = must<HTMLImageElement>(doc, "img");

	assert.equal(extractEmbedPath(embedEl, img), "Camera Captures/a.jpg");
});
