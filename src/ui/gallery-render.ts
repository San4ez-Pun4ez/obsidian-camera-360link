import {
	bulkDeleteControl,
	photoCheckSpec,
	photoDeleteControl,
	selectToggleSpec,
	selectionCountLabel,
	type GalleryButtonSpec,
	type Translate,
} from "./gallery-controls";

/**
 * DOM for the gallery: one card per photo, a toolbar above the grid, an action bar
 * below it. No Obsidian imports — `setIcon` and the translator are injected — so
 * the whole layout is covered by test/gallery-dom.test.ts in JSDOM.
 *
 * ## Why every photo gets its own card
 *
 * 0.8.2 attached the trash button to `img.closest(".internal-embed")` and fell back
 * to `img.parentElement`. That is fine while each embed owns one image, but an
 * Obsidian callout happily renders several images inside the *same* paragraph: the
 * quoted body is joined into one block, and the images are siblings. In that shape
 * every image resolved to the same `<p>`, so:
 *
 * - `.cc-photo` and `position: relative` landed on the paragraph once,
 * - three buttons were appended to it, all at `top: 4px; right: 4px`,
 * - the pile looked like one button on the first photo, and clicks on the second
 *   and third went to whichever button sat on top.
 *
 * The fix is structural, not cosmetic: each image is wrapped in its **own**
 * `.cc-photo` element, and the card — never the paragraph — is the positioning
 * context and the owner of the button.
 *
 * ## Why the toolbar is in the flow
 *
 * It used to be `position: absolute; top: -4px; right: 0` against the callout, which
 * covers the whole grid: `right: 0` therefore landed on the top-right cell, the
 * second photo of a two column grid. A control that hides a photograph is a bug no
 * amount of z-index fixes, so the toolbar is now a normal block above the grid.
 */

export const WRAP_CLASS = "cc-photo";
export const BUTTON_CLASS = "cc-photo-remove";
export const CHECK_CLASS = "cc-photo-check";
export const PATH_ATTR = "data-cc-path";

export const TOOLBAR_CLASS = "cc-gallery-toolbar";
export const TOGGLE_CLASS = "cc-gallery-select-toggle";
export const PANEL_CLASS = "cc-gallery-selection";
export const PANEL_COUNT_CLASS = "cc-gallery-selection-count";
export const PANEL_DELETE_CLASS = "cc-gallery-selection-delete";
export const PANEL_DELETE_LABEL_CLASS = "cc-gallery-selection-delete-label";
export const PANEL_CLEAR_CLASS = "cc-gallery-selection-clear";

/** the callout whose body is the grid */
const GALLERY_SELECTOR = '.callout[data-callout="cc-gallery"]';

export interface GalleryDeps {
	/** `setIcon` from the Obsidian API, injected so this module stays testable */
	setIcon: (el: HTMLElement, icon: string) => void;
	t: Translate;
	/** called with the paths to delete; the caller owns the confirmation dialog */
	onDelete: (paths: string[]) => void;
}

interface GallerySelectionState {
	active: boolean;
	selected: Set<string>;
}

/**
 * Selection lives outside the DOM because a markdown post processor is re-run
 * whenever the note re-renders, which would otherwise drop the selection on every
 * edit. It is keyed by note path, and `active` is per note as well: switching to
 * another note must not leave a delete bar floating over its gallery.
 */
const SELECTION = new Map<string, GallerySelectionState>();

function stateFor(sourcePath: string): GallerySelectionState {
	let state = SELECTION.get(sourcePath);
	if (!state) {
		state = { active: false, selected: new Set<string>() };
		SELECTION.set(sourcePath, state);
	}
	return state;
}

/** true while the gallery of this note is in select mode */
export function isSelecting(sourcePath: string): boolean {
	return stateFor(sourcePath).active;
}

/** the paths ticked in select mode, in insertion order */
export function selectedPaths(sourcePath: string): string[] {
	return Array.from(stateFor(sourcePath).selected);
}

/** drops the selection of one note, used after a deletion */
export function clearSelection(sourcePath: string): void {
	const state = SELECTION.get(sourcePath);
	if (!state) return;
	state.active = false;
	state.selected.clear();
}

/**
 * Recovers the vault path of an embedded image.
 *
 * Two shapes have to be handled, because the plugin supports both link styles:
 *
 * - `![[Camera Captures/Note №1.jpg|400]]` renders a `.internal-embed` span whose
 *   `src` attribute holds the link without the brackets and the width
 * - `![name](Camera Captures/Note №1.jpg)` renders a plain `<img>` whose `src` is
 *   an `app://` URL with the path percent-encoded
 *
 * Anything that looks like a remote URL is rejected: there is no vault file behind
 * it to trash.
 */
export function extractEmbedPath(embed: HTMLElement | null, img: HTMLImageElement): string | null {
	const raw = (embed?.getAttribute("src") ?? "").trim();
	if (raw && !/^[a-z]+:\/\//i.test(raw)) return stripLinkExtras(raw);

	const src = (img.getAttribute("src") ?? "").trim();
	if (!src) return null;
	if (/^https?:\/\//i.test(src) || src.startsWith("data:")) return null;

	const withoutApp = src.replace(/^app:\/\/[^/]+\//i, "");
	try {
		return stripLinkExtras(decodeURIComponent(withoutApp));
	} catch {
		return stripLinkExtras(withoutApp);
	}
}

/** drops a heading or block reference and the `|width` part of a wikilink */
function stripLinkExtras(link: string): string {
	const withoutWidth = link.split("|")[0];
	return withoutLinkAnchor(withoutWidth);
}

function withoutLinkAnchor(link: string): string {
	const url = (link ?? "").trim();
	for (const marker of ["#", "^"]) {
		const at = url.indexOf(marker);
		if (at >= 0) return url.slice(0, at).trim();
	}
	return url;
}

/**
 * The card of one image: the element that carries `position: relative` and owns the
 * buttons.
 *
 * An existing `.cc-photo` that holds exactly this one image is reused, so a
 * re-render does not nest a card inside a card. Anything else — including three
 * images sharing a paragraph — produces a fresh wrapper around that one image.
 */
function ensureCard(img: HTMLImageElement): HTMLElement | null {
	const existing = img.closest<HTMLElement>("." + WRAP_CLASS);
	if (existing && existing.querySelectorAll("img").length === 1) return existing;

	const embed = img.closest<HTMLElement>(".internal-embed, .image-embed");
	// an embed that happens to hold several images is not a card for any of them
	const holder: HTMLElement = embed && embed.querySelectorAll("img").length === 1 ? embed : img;
	if (holder.classList.contains(WRAP_CLASS) && holder.querySelectorAll("img").length === 1) return holder;

	const parent = holder.parentElement;
	if (!parent) return null;

	const card = parent.createDiv({ cls: WRAP_CLASS });
	// createDiv appends at the end, then the card is moved in front of the image it
	// wraps, so the reading order of the note is preserved
	parent.insertBefore(card, holder);
	card.appendChild(holder);
	return card;
}

/** every card of a gallery, with the path it was tagged with */
function cardsOf(container: HTMLElement): Array<{ path: string; card: HTMLElement }> {
	const found: Array<{ path: string; card: HTMLElement }> = [];
	for (const card of Array.from(container.querySelectorAll<HTMLElement>("." + WRAP_CLASS))) {
		const path = card.getAttribute(PATH_ATTR);
		if (!path) continue;
		found.push({ path, card });
	}
	return found;
}

/**
 * Blocks a press from reaching the image embed and the editor around it.
 *
 * A press on the trash button must delete, never open the viewer. `click` alone is
 * not enough: the embed starts its own gesture on `pointerdown`, and by the time
 * `click` fires the viewer is already being prepared. All three phases are
 * therefore stopped, and the button never takes focus away from the note.
 *
 * 0.8.17: the same guard now covers the select toggle and the selection bar. In
 * Live Preview a rendered note is a CodeMirror widget, so an unguarded `mousedown`
 * puts the caret into the block and makes the editor re-render it: the click is
 * lost on the way and the selection bar never appears, exactly as the trash button
 * would have behaved before its guard was added.
 */
function guardPointer(button: HTMLElement): void {
	const stop = (evt: Event): void => {
		evt.preventDefault();
		evt.stopPropagation();
	};
	button.addEventListener("pointerdown", stop);
	button.addEventListener("mousedown", stop);
	button.addEventListener("click", stop);
}

function decorateCard(card: HTMLElement, path: string, sourcePath: string, deps: GalleryDeps): void {
	card.setAttr(PATH_ATTR, path);

	if (!card.querySelector("." + CHECK_CLASS)) {
		const check = card.createEl("button", {
			cls: CHECK_CLASS,
			attr: { "aria-label": deps.t("panel.selectPhoto"), title: deps.t("panel.selectPhoto"), "aria-pressed": "false" },
		});
		guardPointer(check);
		check.addEventListener("click", () => togglePhoto(card, sourcePath, path, deps));
	}

	if (!card.querySelector("." + BUTTON_CLASS)) {
		const spec = photoDeleteControl(deps.t);
		const remove = card.createEl("button", {
			cls: BUTTON_CLASS,
			attr: { "aria-label": spec.title, title: spec.title },
		});
		// the icon is a child SVG: nothing here may rewrite the button's text
		deps.setIcon(remove, spec.icon);
		remove.disabled = spec.disabled;
		guardPointer(remove);
		remove.addEventListener("click", () => deps.onDelete([path]));
	}

	// clicking the photo itself selects it while select mode is on
	if (!card.hasAttribute("data-cc-wired")) {
		card.setAttr("data-cc-wired", "1");
		card.addEventListener("click", () => {
			if (!isSelecting(sourcePath)) return;
			togglePhoto(card, sourcePath, path, deps);
		});
	}
}

/** the callout root of every gallery the processor was handed */
function containersOf(el: HTMLElement): HTMLElement[] {
	const found: HTMLElement[] = [];
	if (el.matches(GALLERY_SELECTOR)) found.push(el);
	for (const child of Array.from(el.querySelectorAll<HTMLElement>(GALLERY_SELECTOR))) {
		found.push(child);
	}
	return found;
}

/**
 * Decorates one gallery: a card and a trash button per photo, a toolbar above the
 * grid and an action bar below it.
 */
export function decorateGalleryPhotos(el: HTMLElement, sourcePath: string, deps: GalleryDeps): void {
	for (const container of containersOf(el)) {
		for (const img of Array.from(container.querySelectorAll("img"))) {
			const card = ensureCard(img);
			if (!card) continue;

			const embed = img.closest<HTMLElement>(".internal-embed, .image-embed");
			const path = extractEmbedPath(embed, img);
			// a remote image has no vault file behind it, so it gets no controls
			if (!path) continue;

			decorateCard(card, path, sourcePath, deps);
		}

		renderToolbar(container, deps, sourcePath);
		renderSelectionPanel(container, deps, sourcePath);
		syncGalleryUi(container, deps, sourcePath);
	}
}

function togglePhoto(card: HTMLElement, sourcePath: string, path: string, deps: GalleryDeps): void {
	const state = stateFor(sourcePath);
	state.active = true;
	if (state.selected.has(path)) state.selected.delete(path);
	else state.selected.add(path);
	syncGalleryUi(card.closest<HTMLElement>(GALLERY_SELECTOR) ?? card.parentElement ?? card, deps, sourcePath);
}

/** the grid element of the callout, the one that must not be covered by a control */
function contentOf(container: HTMLElement): HTMLElement | null {
	for (const child of Array.from(container.children)) {
		if (child.classList.contains("callout-content")) return child as HTMLElement;
	}
	return null;
}

/**
 * The toolbar, above the grid and in the normal flow.
 *
 * Inserted before `.callout-content`, so it occupies its own row: it cannot cover a
 * photograph at any column count or panel width, which is what the absolute
 * positioning used to do.
 */
function renderToolbar(container: HTMLElement, deps: GalleryDeps, sourcePath: string): void {
	if (container.querySelector("." + TOOLBAR_CLASS)) return;

	const toolbar = container.createDiv({ cls: TOOLBAR_CLASS });
	const content = contentOf(container);
	if (content && content.parentElement === container) container.insertBefore(toolbar, content);
	else container.insertBefore(toolbar, container.firstChild);

	const spec = selectToggleSpec(deps.t, false);
	const toggle = toolbar.createEl("button", {
		cls: TOGGLE_CLASS,
		text: spec.label,
		attr: { title: spec.title, "aria-label": spec.title },
	});
	guardPointer(toggle);
	toggle.addEventListener("click", (evt: MouseEvent) => {
		evt.preventDefault();
		evt.stopPropagation();
		const state = stateFor(sourcePath);
		state.active = !state.active;
		if (!state.active) state.selected.clear();
		syncGalleryUi(container, deps, sourcePath);
	});
}

/**
 * The action bar, below the grid.
 *
 * Built once and then only updated: the bulk button holds an SVG icon, so tearing
 * the bar down on every re-render would drop it.
 */
function renderSelectionPanel(container: HTMLElement, deps: GalleryDeps, sourcePath: string): void {
	if (container.querySelector("." + PANEL_CLASS)) return;

	const panel = container.createDiv({ cls: PANEL_CLASS });
	/*
	 * The whole bar, not only its buttons: a press on the padding between them would
	 * otherwise reach the editor and re-render the block the bar lives in.
	 */
	guardPointer(panel);
	panel.createSpan({ cls: PANEL_COUNT_CLASS, text: selectionCountLabel(deps.t, 0) });

	const spec = bulkDeleteControl(deps.t, 0);
	const del = panel.createEl("button", {
		cls: PANEL_DELETE_CLASS + " mod-warning",
		attr: { "aria-label": spec.title, title: spec.title, "aria-disabled": "true" },
	});
	deps.setIcon(del, spec.icon);
	// the label lives in its own span: setIcon owns the button's other children
	del.createSpan({ cls: PANEL_DELETE_LABEL_CLASS, text: spec.label });
	del.disabled = spec.disabled;
	guardPointer(del);
	del.addEventListener("click", (evt: MouseEvent) => {
		evt.preventDefault();
		evt.stopPropagation();
		const chosen = selectedPaths(sourcePath);
		if (!chosen.length) return;
		deps.onDelete(chosen);
	});

	const clear = panel.createEl("button", {
		cls: PANEL_CLEAR_CLASS,
		text: deps.t("panel.clearSelection"),
	});
	guardPointer(clear);
	clear.addEventListener("click", (evt: MouseEvent) => {
		evt.preventDefault();
		evt.stopPropagation();
		clearSelection(sourcePath);
		syncGalleryUi(container, deps, sourcePath);
	});
}

/**
 * Mirrors the selection state onto the DOM.
 *
 * Only the label span of the bulk button is rewritten, never the button itself: a
 * `setText` there would replace its children and take the icon with them. The bar's
 * visibility follows select mode, not the count, so the button stays where the user
 * looks for it and simply goes disabled at zero.
 *
 * Visibility goes through `setCssStyles()`, the documented helper; assigning the
 * style field directly is what `obsidianmd/no-static-styles-assignment` rejects.
 */
export function syncGalleryUi(container: HTMLElement, deps: GalleryDeps, sourcePath: string): void {
	const state = stateFor(sourcePath);
	const t = deps.t;

	if (state.active) container.addClass("cc-selecting");
	else container.removeClass("cc-selecting");

	for (const { path, card } of cardsOf(container)) {
		const selected = state.selected.has(path);
		if (selected) card.addClass("is-selected");
		else card.removeClass("is-selected");

		const check = card.querySelector<HTMLElement>("." + CHECK_CLASS);
		if (check) {
			check.setText(photoCheckSpec(t, selected).label);
			check.setAttr("aria-pressed", selected ? "true" : "false");
		}
	}

	const toggle = container.querySelector<HTMLButtonElement>("." + TOGGLE_CLASS);
	if (toggle) {
		const spec = selectToggleSpec(t, state.active);
		toggle.setText(spec.label);
		toggle.setAttr("title", spec.title);
		if (state.active) toggle.addClass("is-active");
		else toggle.removeClass("is-active");
	}

	const panel = container.querySelector<HTMLElement>("." + PANEL_CLASS);
	if (panel) {
		const count = state.selected.size;
		panel.setCssStyles({ display: state.active ? "flex" : "none" });

		const label = panel.querySelector<HTMLElement>("." + PANEL_COUNT_CLASS);
		if (label) label.setText(selectionCountLabel(t, count));

		const del = panel.querySelector<HTMLButtonElement>("." + PANEL_DELETE_CLASS);
		if (del) {
			const spec: GalleryButtonSpec = bulkDeleteControl(t, count);
			const labelEl = del.querySelector<HTMLElement>("." + PANEL_DELETE_LABEL_CLASS);
			if (labelEl) labelEl.setText(spec.label);
			del.disabled = spec.disabled;
			del.setAttr("aria-disabled", spec.disabled ? "true" : "false");
			del.setAttr("aria-label", spec.title);
			del.setAttr("title", spec.title);
		}
	}
}
