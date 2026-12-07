import type { PtzAxis, StepDirection } from "./ptz";

/**
 * Encoder plumbing: pure, no Obsidian import, no timers of its own.
 *
 * A Logitech Crown or a Ulanzi dial can emit a hundred events while it spins.
 * Sending a hundred `applyConstraints` calls to a UVC device is how the driver
 * gets stuck: each one is a USB control transfer, and they queue up faster than
 * the camera answers. Two rules fix that:
 *
 * 1. **Coalescing.** Deltas are summed per axis, so twenty clicks become one step
 *    of twenty. The camera only ever receives the value the user meant to reach.
 * 2. **One flush in flight.** The caller schedules the flush; this module only
 *    decides what the flush contains, which is why it can be tested without a
 *    camera or a clock.
 */

export interface StepTotals {
	zoom: number;
	pan: number;
	tilt: number;
}

export function emptyTotals(): StepTotals {
	return { zoom: 0, pan: 0, tilt: 0 };
}

/** how many steps are waiting for each axis */
export type PendingSteps = StepTotals;

/** what the wheel or the dial asked for */
export interface WheelIntent {
	axis: PtzAxis;
	direction: StepDirection;
}

export interface WheelModifiers {
	shiftKey: boolean;
	altKey: boolean;
	ctrlKey?: boolean;
	metaKey?: boolean;
}

/**
 * The axis and direction of one wheel event.
 *
 * Plain wheel is zoom, because that is the gesture people already use on a
 * photo. Shift turns it into pan and Alt into tilt, mirroring how the same
 * gesture reaches the other two axes without a second device.
 *
 * Returns null when the event should be ignored: a zero delta (a horizontal
 * trackpad swipe sends `deltaY: 0`) or a modifier combination with no meaning.
 */
export function wheelIntent(deltaY: number, modifiers: WheelModifiers): WheelIntent | null {
	if (!Number.isFinite(deltaY) || deltaY === 0) return null;
	// deltaY > 0 means the wheel was rolled towards the user
	const direction: StepDirection = deltaY > 0 ? -1 : 1;

	if (modifiers.altKey) return { axis: "tilt", direction };
	if (modifiers.shiftKey) return { axis: "pan", direction };
	if (modifiers.ctrlKey || modifiers.metaKey) return null;
	return { axis: "zoom", direction };
}

/**
 * Accumulates steps between two camera round trips.
 *
 * `add` returns the totals that are now pending; the caller flushes them no more
 * often than the camera can answer. `take` returns the totals and clears them, so
 * a flush that throws cannot leave the same steps queued for the next attempt.
 */
export class StepAccumulator {
	private totals: StepTotals = emptyTotals();

	add(axis: PtzAxis, direction: StepDirection): PendingSteps {
		this.totals[axis] += direction;
		return { ...this.totals };
	}

	pending(): PendingSteps {
		return { ...this.totals };
	}

	/** true when nothing is queued */
	isEmpty(): boolean {
		return this.totals.zoom === 0 && this.totals.pan === 0 && this.totals.tilt === 0;
	}

	/** returns the queued steps and resets, so a flush runs exactly once */
	take(): PendingSteps | null {
		if (this.isEmpty()) return null;
		const out = { ...this.totals };
		this.totals = emptyTotals();
		return out;
	}

	clear(): void {
		this.totals = emptyTotals();
	}
}

/**
 * The delay before a queued step is sent.
 *
 * Short enough that a single click feels immediate, long enough that a spin of a
 * few hundred milliseconds arrives as one step. 70 ms is below the ~100 ms at
 * which a user starts to notice lag and above the ~40 ms gap between events of a
 * fast wheel.
 */
export const FLUSH_DELAY_MS = 70;

/**
 * Turns accumulated steps into a human sentence for the status line, so a burst
 * of input is visible instead of silent. Kept here rather than in the view to
 * keep the wording out of the DOM code.
 */
export function describeTotals(totals: StepTotals): string {
	const parts: string[] = [];
	if (totals.zoom) parts.push("zoom " + (totals.zoom > 0 ? "+" : "") + totals.zoom);
	if (totals.pan) parts.push("pan " + (totals.pan > 0 ? "+" : "") + totals.pan);
	if (totals.tilt) parts.push("tilt " + (totals.tilt > 0 ? "+" : "") + totals.tilt);
	return parts.join(", ");
}
