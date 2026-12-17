import { guardPointer } from "./pointer-guard";

/**
 * The two buttons of the ```camera-actions``` block.
 *
 * They are built in a module of their own for the same reason the template button
 * and the strip button are (`./panel-actions`): `src/main.ts` imports Obsidian and
 * cannot be rendered in JSDOM, so anything that has to be asserted about the DOM of
 * a note has to live outside it.
 *
 * ## Why the guard matters here (0.8.18)
 *
 * A code block processor renders its block inside the note, which in Live Preview is
 * a CodeMirror widget. An unguarded press puts the caret into the widget, the editor
 * re-renders the block, and the click never arrives — the button appears dead. The
 * gallery controls have carried this guard since 0.8.3; these two buttons were left
 * with a bare `click` listener and are closed here with the same shared module.
 */

/** the row that holds the buttons */
export const ACTIONS_ROW_CLASS = "cc-inline-actions";

/** one button of the row */
export const ACTIONS_BUTTON_CLASS = "cc-inline-btn";

export interface ActionsBlockDeps {
	t: (key: string) => string;
	/** the inline button: capture at once and write the photo into this note */
	onQuickCapture: () => void;
	/** the setup button: open the side panel */
	onCameraSetup: () => void;
}

export interface ActionsBlockHandle {
	row: HTMLElement;
	quick: HTMLButtonElement;
	setup: HTMLButtonElement;
}

/**
 * Draws the row: **📷 Quick Capture** and **🎛️ Camera Setup**.
 *
 * The handlers are synchronous callbacks: an `async` listener hands a Promise to a
 * slot that expects nothing back, which is what the submission gate rejects. The
 * caller starts its own work with `void`.
 */
export function renderActionsBlock(el: HTMLElement, deps: ActionsBlockDeps): ActionsBlockHandle {
	const row = el.createDiv({ cls: ACTIONS_ROW_CLASS });

	const quick = row.createEl("button", {
		text: deps.t("block.quickCapture"),
		cls: ACTIONS_BUTTON_CLASS + " mod-cta",
		attr: { title: deps.t("block.quickCaptureTooltip") },
	});
	guardPointer(quick);
	quick.addEventListener("click", () => deps.onQuickCapture());

	const setup = row.createEl("button", {
		text: deps.t("block.cameraSetup"),
		cls: ACTIONS_BUTTON_CLASS,
		attr: { title: deps.t("block.cameraSetupTooltip") },
	});
	guardPointer(setup);
	setup.addEventListener("click", () => deps.onCameraSetup());

	return { row, quick, setup };
}
