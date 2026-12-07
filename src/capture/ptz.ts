/**
 * PTZ math: pure functions, no Obsidian import, so every rule here is unit
 * tested without a camera.
 *
 * A UVC driver reports its own range for each axis, and the ranges are not
 * comparable: zoom is `1..4` on one camera and `100..400` on another, pan can be
 * `-360..360`, `10..90` or — on an Insta360 Link — `-522000..522000`. Nothing in
 * this module assumes a scale: a step is a share of the range the device actually
 * reported, so "one encoder click" means the same thing on every camera.
 *
 * The Insta360 range is also why the share is allowed to be fractional. One
 * percent of a million units is a visible jump, so the settings offer tenths of a
 * percent; everything here therefore has to survive `0.1`, `0.2` and `0.5` without
 * producing a value with a floating tail, which some drivers reject outright.
 */

export interface RangeLike {
	min: number;
	max: number;
	step?: number;
}

export type PtzAxis = "zoom" | "pan" | "tilt";

/** the directions an encoder or a button can push an axis */
export type StepDirection = 1 | -1;

/** used when a caller passes a broken share, matching the settings default */
const FALLBACK_STEP_PERCENT = 10;

/**
 * Five slots, because that is what fits on one Stream Deck page next to the
 * shutter. `id` is stable so a slot keeps its name when the array is reordered.
 */
export const MAX_PTZ_PRESETS = 5;

export interface PtzPreset {
	/** `preset-1` … `preset-5`, the slot the command refers to */
	id: string;
	/** user-visible name, renamed in the settings */
	name: string;
	pan?: number;
	tilt?: number;
	zoom?: number;
}

/** `preset-1` for slot 0; the commands use these ids */
export function presetSlotId(index: number): string {
	return "preset-" + (index + 1);
}

/** `Preset 1` for slot 0, the default name */
export function presetSlotName(index: number): string {
	return "Preset " + (index + 1);
}

/** the five empty slots, used as the default and as the migration floor */
export function emptyPtzPresets(): PtzPreset[] {
	const slots: PtzPreset[] = [];
	for (let i = 0; i < MAX_PTZ_PRESETS; i += 1) {
		slots.push({ id: presetSlotId(i), name: presetSlotName(i) });
	}
	return slots;
}

/** true when the slot holds no captured position */
export function isPresetEmpty(preset: PtzPreset | undefined): boolean {
	if (!preset) return true;
	return preset.pan === undefined && preset.tilt === undefined && preset.zoom === undefined;
}

/**
 * Trims a float to six decimals.
 *
 * `0.1 + 0.2` is `0.30000000000000004` in binary floating point, and a constraint
 * carrying that tail is refused by some UVC drivers. Six decimals is far below the
 * smallest step any camera reports, so the trim only removes noise.
 */
function trimFloat(value: number): number {
	return Number(value.toFixed(6));
}

/**
 * Snaps a value onto the driver grid and clamps it into the range.
 *
 * Two details matter here:
 *
 * - a non-finite value (a `NaN` from an unset slider, `Infinity` from a division
 *   by zero) falls back to the **low end**, which is the value the driver treats
 *   as "no movement", never to `NaN`, which `applyConstraints` rejects;
 * - the snapped result is trimmed of its floating tail, because
 *   `Math.round(12) * 0.1` is `1.2000000000000002`.
 *
 * A driver that reports an integer range keeps integer values, which is the case
 * for the Insta360 pan and tilt: their step is `1` over a range of a million.
 */
export function clampToRange(value: number, range: RangeLike): number {
	if (!Number.isFinite(value)) return range.min;
	const clamped = Math.min(range.max, Math.max(range.min, value));
	const step = range.step && range.step > 0 ? range.step : 1;
	if (step >= 1) return Math.round(clamped);
	const snapped = Math.round(clamped / step) * step;
	return trimFloat(snapped);
}

/**
 * The distance of one step, as a share of the reported range.
 *
 * `percent` comes from the settings and may be fractional: a tenth of a percent of
 * the Insta360 pan range is a little over a thousand units, which is the difference
 * between framing a cartridge and overshooting it. The result never drops below the
 * driver's own step — a click that rounds to zero would look like a dropped key —
 * and is trimmed of its floating tail.
 */
export function stepSizeFor(range: RangeLike, percent: number): number {
	const span = Math.abs(range.max - range.min);
	const share = Number.isFinite(percent) && percent > 0 ? percent : FALLBACK_STEP_PERCENT;
	const fromPercent = (span * share) / 100;
	const driverStep = range.step && range.step > 0 ? range.step : 1;
	return trimFloat(Math.max(driverStep, fromPercent));
}

/** the value a step starts from: the current one, or the middle of the range */
function stepOrigin(current: number | undefined, range: RangeLike): number {
	if (typeof current === "number" && Number.isFinite(current)) return current;
	return trimFloat((range.min + range.max) / 2);
}

/**
 * Several steps at once, which is what the encoder accumulator produces.
 *
 * One call with `count: 7` is not the same as seven calls with `count: 1`: a
 * single constraint change is one USB control transfer, and sending seven of them
 * for one spin of a dial is exactly how a UVC driver stalls. Counting in one go
 * also means the camera never visits the six intermediate positions.
 *
 * `invert` exists because a Crown turned clockwise and a Stream Deck dial pushed
 * right are not the same sign in the user's head, and there is no convention a
 * driver could report.
 */
export function applyStepCount(
	current: number | undefined,
	range: RangeLike,
	count: number,
	percent: number,
	invert = false,
): number {
	const from = stepOrigin(current, range);
	if (!Number.isFinite(count) || count === 0) return clampToRange(from, range);
	const sign = invert ? -1 : 1;
	return clampToRange(from + stepSizeFor(range, percent) * count * sign, range);
}

/** one step along an axis, the shape a button press has */
export function applyStep(
	current: number | undefined,
	range: RangeLike,
	direction: StepDirection,
	percent: number,
	invert = false,
): number {
	return applyStepCount(current, range, direction, percent, invert);
}

/**
 * The next preset slot for `Next Preset` / `Previous Preset`.
 *
 * Wraps around, so a single button can cycle all five slots, which is what a
 * Stream Deck key is usually bound to. Empty slots are skipped: cycling into a
 * slot that would move the camera nowhere looks like a dropped key press.
 */
export function nextPresetIndex(current: number, presets: PtzPreset[], delta: StepDirection): number {
	const count = presets.length;
	if (!count) return -1;

	const usable: number[] = [];
	for (let i = 0; i < count; i += 1) {
		if (!isPresetEmpty(presets[i])) usable.push(i);
	}
	if (!usable.length) return -1;

	const at = usable.indexOf(current);
	if (at < 0) return delta > 0 ? usable[0] : usable[usable.length - 1];

	const next = (at + delta + usable.length) % usable.length;
	return usable[next];
}

/**
 * Reads the stored preset slots, keeping the fixed array of five.
 *
 * A stored array of the wrong length, junk values or a missing name must not
 * break the settings tab, so every slot is rebuilt from the defaults and then
 * filled with whatever valid numbers were stored.
 */
export function sanitizePtzPresets(stored: unknown): PtzPreset[] {
	const slots = emptyPtzPresets();
	if (!Array.isArray(stored)) return slots;

	for (let i = 0; i < slots.length; i += 1) {
		const raw: unknown = stored[i];
		if (typeof raw !== "object" || raw === null) continue;
		const record = raw as Record<string, unknown>;
		const name = typeof record.name === "string" ? record.name.trim() : "";
		if (name) slots[i].name = name;
		for (const axis of ["pan", "tilt", "zoom"] as const) {
			const value = record[axis];
			if (typeof value === "number" && Number.isFinite(value)) slots[i][axis] = value;
		}
	}
	return slots;
}

/** the constraint patch for one slot, skipping axes the slot never captured */
export function presetToPtzPatch(preset: PtzPreset): Record<string, number> {
	const patch: Record<string, number> = {};
	if (typeof preset.pan === "number") patch.pan = preset.pan;
	if (typeof preset.tilt === "number") patch.tilt = preset.tilt;
	if (typeof preset.zoom === "number") patch.zoom = preset.zoom;
	return patch;
}

/** a compact one-line description for the settings list */
export function describePtzPreset(preset: PtzPreset): string {
	if (isPresetEmpty(preset)) return "empty";
	const parts: string[] = [];
	if (typeof preset.pan === "number") parts.push("pan " + preset.pan);
	if (typeof preset.tilt === "number") parts.push("tilt " + preset.tilt);
	if (typeof preset.zoom === "number") parts.push("zoom " + preset.zoom);
	return parts.join(" · ");
}
