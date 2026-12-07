import type { CollectionCameraSettings } from "../settings";
import {
	applyControls,
	CameraControls,
	CameraState,
	readControls,
	readState,
	resetCameraPatch,
} from "./controls";
import { FLUSH_DELAY_MS, StepAccumulator, StepTotals } from "./encoder";
import { applyStepCount, PtzAxis, StepDirection } from "./ptz";

/**
 * Timers go through `globalThis`, not `window`.
 *
 * This module is unit tested in Node, where `window` does not exist, and it runs
 * in the Obsidian renderer, where `globalThis` is the same object. Using the bare
 * `setTimeout` would read as an implicit global to the review; `globalThis` is
 * explicit and works in both runtimes.
 */
function setTimer(fn: () => void, ms: number): number {
	return globalThis.setTimeout(fn, ms) as unknown as number;
}

function clearTimer(id: number): void {
	globalThis.clearTimeout(id);
}

/**
 * The patch one flush should send, computed from the live camera state.
 *
 * Pure on purpose: the coalescing rule ("seven clicks are one 210-unit move") is
 * the part that is easy to get wrong, so it is tested without a camera. Only the
 * axes the device reports and only the axes that actually moved are included: a
 * constraint for an axis the driver does not have is rejected as a whole, which
 * would silently drop the movement that was correct.
 */
export function buildStepPatch(
	state: CameraState,
	controls: CameraControls,
	totals: StepTotals,
	settings: CollectionCameraSettings,
): Record<string, number> {
	const patch: Record<string, number> = {};

	if (controls.zoom && totals.zoom !== 0) {
		patch.zoom = applyStepCount(state.zoom, controls.zoom, totals.zoom, settings.ptzZoomStep, settings.ptzInvertZoom);
	}
	if (controls.pan && totals.pan !== 0) {
		patch.pan = applyStepCount(state.pan, controls.pan, totals.pan, settings.ptzPanStep, settings.ptzInvertPan);
	}
	if (controls.tilt && totals.tilt !== 0) {
		patch.tilt = applyStepCount(state.tilt, controls.tilt, totals.tilt, settings.ptzTiltStep, settings.ptzInvertTilt);
	}

	return patch;
}

export interface PtzQueueOptions {
	/** the live stream, or null when the camera is released */
	getStream: () => MediaStream | null;
	getSettings: () => CollectionCameraSettings;
	/** called with the patch that was really sent, for the readouts */
	onApplied?: (patch: Record<string, number>) => void;
	onError?: (error: string) => void;
}

/**
 * One queue per input source.
 *
 * The panel's wheel owns one instance, the palette commands that an encoder is
 * bound to own another. They are separate because they are separate devices: a
 * spin of a Crown and a tap on a Stream Deck key must not cancel each other, and
 * each has to coalesce its own burst. They meet at `applyConstraints`, which is
 * where the camera is the single arbiter anyway.
 */
export class PtzQueue {
	private accumulator = new StepAccumulator();
	private timer: number | null = null;

	constructor(private options: PtzQueueOptions) {}

	/** true while clicks are waiting for the next flush */
	get pending(): boolean {
		return !this.accumulator.isEmpty();
	}

	/**
	 * Adds one click and arms the flush.
	 *
	 * Returns false when there is no live stream, so a command bound to a key can
	 * report "open the panel" once instead of queueing clicks that go nowhere.
	 */
	step(axis: PtzAxis, direction: StepDirection): boolean {
		if (!this.options.getStream()) return false;
		this.accumulator.add(axis, direction);
		this.arm();
		return true;
	}

	private arm(): void {
		if (this.timer !== null) return;
		this.timer = setTimer(() => {
			this.timer = null;
			void this.flush();
		}, FLUSH_DELAY_MS);
	}

	/** sends everything queued as one constraint change */
	async flush(): Promise<Record<string, number> | null> {
		const totals = this.accumulator.take();
		if (!totals) return null;

		const stream = this.options.getStream();
		if (!stream) return null;

		const patch = buildStepPatch(readState(stream), readControls(stream), totals, this.options.getSettings());
		if (!Object.keys(patch).length) return null;

		try {
			await applyControls(stream, patch);
		} catch (error) {
			this.options.onError?.(String(error));
			return null;
		}

		this.options.onApplied?.(patch);
		return patch;
	}

	/**
	 * Centres the gimbal and drops the digital zoom, whatever is still queued.
	 *
	 * Returns false when the device reports none of those axes: the caller turns
	 * that into "this camera has no PTZ" rather than a silent no-op.
	 */
	async reset(): Promise<boolean> {
		this.clear();
		const stream = this.options.getStream();
		if (!stream) return false;

		const patch = resetCameraPatch(readControls(stream));
		if (!Object.keys(patch).length) return false;

		try {
			await applyControls(stream, patch);
		} catch (error) {
			this.options.onError?.(String(error));
			return false;
		}
		return true;
	}

	/** drops the queue and the pending timer, used when the camera is released */
	clear(): void {
		if (this.timer !== null) {
			clearTimer(this.timer);
			this.timer = null;
		}
		this.accumulator.clear();
	}
}
