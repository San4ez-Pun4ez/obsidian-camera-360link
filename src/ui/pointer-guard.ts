/**
 * One guard for every control that is rendered *inside a note*.
 *
 * ## Why a control inside a note needs this at all
 *
 * In Reading view a note is plain DOM and a `click` listener is enough. In Live
 * Preview the rendered note is a CodeMirror widget: a press that is not cancelled
 * puts the caret into the block, the editor re-renders the widget, and the element
 * the user pressed is replaced before `mouseup` arrives. The `click` never reaches
 * the button, so the handler never runs — the control looks dead, and it looks dead
 * only in Live Preview.
 *
 * The first symptom of this was the gallery trash button, which is why it has
 * carried a guard since 0.8.3: an unguarded press opened the image viewer instead of
 * asking about the deletion. The select toggle and the selection bar were left with
 * a bare `click` listener and broke in exactly the same way in 0.8.17; the
 * `camera-actions` block buttons were left the same way until 0.8.18.
 *
 * ## What the guard does, and what it deliberately does not
 *
 * `pointerdown`, `mousedown` and `click` are cancelled and stopped at the element:
 * the press never reaches the embed, the editor or the document. `click` is also
 * cancelled, because the image embed starts its own gesture and has to keep not
 * receiving it.
 *
 * It does **not** touch the keyboard. Enter and Space on a focused button dispatch
 * `click` and nothing else, so the guard cancels the default action of an event that
 * has none, and the separately registered click handler still runs — stopping
 * propagation does not stop other listeners on the same element.
 *
 * One consequence is worth writing down instead of hiding: because `mousedown` is
 * cancelled, a mouse click does not move focus into the button. That is the point
 * (focus belongs to the note), but a keyboard user reaches these controls with Tab,
 * not by clicking first.
 */

/** the phases a press goes through before it becomes a click */
const GUARDED_EVENTS = ["pointerdown", "mousedown", "click"] as const;

/** marks an element that already carries the guard, so it is never attached twice */
export const POINTER_GUARD_ATTR = "data-cc-pointer-guard";

/**
 * Cancels the press at `target`.
 *
 * Idempotent: a re-render creates a new element, but a second call on the same one
 * would stack a duplicate listener, and a duplicate `preventDefault` is harmless
 * while a duplicate guard is still a thing nobody wants to reason about.
 */
export function guardPointer(target: HTMLElement): void {
	if (target.hasAttribute(POINTER_GUARD_ATTR)) return;
	target.setAttribute(POINTER_GUARD_ATTR, "1");

	const stop = (evt: Event): void => {
		evt.preventDefault();
		evt.stopPropagation();
	};
	for (const type of GUARDED_EVENTS) target.addEventListener(type, stop);
}

/**
 * Cancels the press only while `active()` says so.
 *
 * Used for containers that must stay fully usable in their normal state: the card
 * of a photograph has to keep opening the viewer when select mode is off, and stop
 * handing the press to the editor — and toggling the selection instead — when it is
 * on. The check runs at event time, so one listener serves both states.
 */
export function guardPointerWhile(target: HTMLElement, active: () => boolean): void {
	const stop = (evt: Event): void => {
		if (!active()) return;
		evt.preventDefault();
		evt.stopPropagation();
	};
	target.addEventListener("pointerdown", stop);
	target.addEventListener("mousedown", stop);
	target.addEventListener("click", stop);
}
