/**
 * Burst mode bookkeeping: pure, no Obsidian import.
 *
 * A burst is not "hold the shutter down": the camera is a UVC device, and a
 * second `takePhoto` while the first is still encoding simply fails. So a burst
 * here means a session that keeps the shutter one keystroke away and writes every
 * frame straight into the gallery, with a counter and a flash so the user can see
 * that the frame was taken without the note jumping into view.
 */

/** how long the preview flash stays visible, in milliseconds */
export const FLASH_MS = 140;

/** the class toggled on the preview during a capture, styled in styles.css */
export const FLASH_CLASS = "cc-flash";

/**
 * Counts the frames of one session.
 *
 * Reset only when the user clears the session, never when the panel re-renders:
 * the counter is the answer to "did the last click land", and a number that
 * resets on every focus change cannot answer that.
 */
export class BurstCounter {
	private count = 0;

	increment(): number {
		this.count += 1;
		return this.count;
	}

	get value(): number {
		return this.count;
	}

	reset(): void {
		this.count = 0;
	}
}

/** `12` -> `12 shots`, for the panel footer */
export function describeBurst(count: number): string {
	if (count <= 0) return "no shots yet";
	return count === 1 ? "1 shot" : count + " shots";
}

/**
 * The index a burst frame should get.
 *
 * The file name index is derived from the folder (`nextIndex`), not from the
 * counter: a burst can start on a note that already has photos, and restarting at
 * one would collide with the shoot from yesterday. This function only says what
 * the label for the counter is, which is why it is trivially testable.
 */
export function burstLabel(count: number, total: string): string {
	return "Burst " + count + " · " + total;
}
