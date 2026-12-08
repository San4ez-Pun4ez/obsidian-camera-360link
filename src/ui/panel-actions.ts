/**
 * Small renderers the capture panel shares with the tests.
 *
 * `CameraView` extends `ItemView` and imports the app typings, so it cannot be
 * rendered outside Obsidian. The buttons that carry an icon are built here instead:
 * they take `setIcon` as a dependency, touch nothing but the DOM helpers Obsidian
 * puts on `Element.prototype`, and can therefore be asserted in JSDOM the same way
 * the gallery renderer is.
 */

export interface TemplateButtonDeps {
	/** `setIcon` from the Obsidian API, injected so this module stays importable */
	setIcon: (el: HTMLElement, icon: string) => void;
	t: (key: string) => string;
	onInsert: () => void;
}

export interface StripRemoveDeps {
	setIcon: (el: HTMLElement, icon: string) => void;
	t: (key: string) => string;
	onRemove: () => void;
}

/** the Lucide name Obsidian ships for a layout or a template */
export const TEMPLATE_ICON = "layout-template";

/** the Lucide trash the gallery already uses, so the two delete controls match */
export const TRASH_ICON = "trash-2";

/** class on the button itself, kept for a theme to hook into */
export const TEMPLATE_BUTTON_CLASS = "cc-template-btn";

/** the label lives in its own span, so a re-render cannot wipe the icon */
export const TEMPLATE_LABEL_CLASS = "cc-template-label";

/** the per-frame delete button in the session strip */
export const STRIP_REMOVE_CLASS = "cc-cell-remove";

/**
 * Adds the "insert template" button to the action row of the capture panel.
 *
 * Two details matter:
 *
 * 1. the icon goes in through the injected `setIcon` and the label into a child
 *    span — `setIcon` writes an SVG child, and a later `setText` on the button
 *    itself would replace it, which is exactly what happened to the gallery trash
 *    button before 0.8.2;
 * 2. the accessible name and the tooltip are the same sentence, so a screen reader
 *    and a hover say the same thing about a button whose icon alone is ambiguous.
 */
export function renderTemplateButton(host: HTMLElement, deps: TemplateButtonDeps): HTMLButtonElement {
	const tip = deps.t("panel.insertTemplateTooltip");
	const button = host.createEl("button", {
		cls: TEMPLATE_BUTTON_CLASS,
		attr: { title: tip, "aria-label": tip },
	});
	deps.setIcon(button, TEMPLATE_ICON);
	button.createSpan({ cls: TEMPLATE_LABEL_CLASS, text: deps.t("panel.insertTemplate") });
	button.addEventListener("click", () => deps.onInsert());
	return button;
}

/**
 * The delete button of one frame in the session strip.
 *
 * 0.8.4 and earlier put a text `×` here while the gallery had already moved to the
 * Lucide `trash-2` icon, so the same action looked like two different controls
 * depending on where the photo was. The icon is set through `setIcon` into an
 * icon-only button, with the accessible name in `aria-label` and `title`: the
 * button is 20 px square and a visible word would not fit on a thumbnail.
 */
export function renderStripRemoveButton(host: HTMLElement, deps: StripRemoveDeps): HTMLButtonElement {
	const tip = deps.t("panel.remove");
	const button = host.createEl("button", {
		cls: STRIP_REMOVE_CLASS,
		attr: { title: tip, "aria-label": tip },
	});
	deps.setIcon(button, TRASH_ICON);
	button.addEventListener("click", () => deps.onRemove());
	return button;
}
