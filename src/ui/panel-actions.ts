/**
 * The one action of the capture panel that is worth its own module.
 *
 * `CameraView` extends `ItemView` and imports the app typings, so it cannot be
 * rendered outside Obsidian. The template button is built here instead: it takes
 * `setIcon` as a dependency, touches nothing but the DOM helpers Obsidian puts on
 * `Element.prototype`, and can therefore be asserted in JSDOM like the gallery
 * renderer is.
 */

export interface TemplateButtonDeps {
	/** `setIcon` from the Obsidian API, injected so this module stays importable */
	setIcon: (el: HTMLElement, icon: string) => void;
	t: (key: string) => string;
	onInsert: () => void;
}

/** the Lucide name Obsidian ships for a layout or a template */
export const TEMPLATE_ICON = "layout-template";

/** class on the button itself, kept for a theme to hook into */
export const TEMPLATE_BUTTON_CLASS = "cc-template-btn";

/** the label lives in its own span, so a re-render cannot wipe the icon */
export const TEMPLATE_LABEL_CLASS = "cc-template-label";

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
