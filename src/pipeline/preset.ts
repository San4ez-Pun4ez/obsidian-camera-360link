import type { CollectionCameraSettings } from "../settings";
import { withPack } from "./preset-pack";

export interface Preset {
	id: string;
	/** display name, identical in both languages (Original, 16:9, 1:1) */
	name: string;
	/** crop aspect, width / height; 0 means keep the whole capture untouched */
	aspect: number;
	/**
	 * Shrinks the crop inward as a fraction of each side, so the frame lands
	 * slightly inside the capture. It never adds a border of background: the
	 * canvas always ends up exactly as large as the cropped region.
	 */
	marginPct: number;
	/** legacy field, no longer painted behind the photo; kept so stored presets load */
	background: string;
	borderPx: number;
	borderColor: string;
	/** cap for the output long side in px; 0 keeps the crop at native resolution */
	longSide: number;
	/** jpeg quality 0..1; the global image quality setting overrides it */
	quality: number;
}

/**
 * Framing presets are applied at capture time, which is why the untouched file is
 * also kept in the raw folder: a preset change can be re-rendered later.
 *
 * `longSide: 0` is deliberate. The canvas takes the size of the crop region, so a
 * 4:3 preset on a 3840×2160 capture produces 2880×2160 of real pixels instead of
 * a downscaled 2400×1800 or a padded 3840×2160. Scaling down to a round number
 * only threw detail away.
 *
 * Both orientations are listed for every ratio, because a cartridge photographed
 * lying down and a box photographed standing up need different crops and the
 * camera is mounted in a fixed position.
 */
export const DEFAULT_PRESETS: Preset[] = [
	{
		id: "original",
		name: "Original",
		aspect: 0,
		marginPct: 0,
		background: "#000000",
		borderPx: 0,
		borderColor: "#2a2a2a",
		longSide: 0,
		quality: 0.95,
	},
	{
		id: "sixteen-nine",
		name: "16:9",
		aspect: 16 / 9,
		marginPct: 0,
		background: "#000000",
		borderPx: 0,
		borderColor: "#2a2a2a",
		longSide: 0,
		quality: 0.95,
	},
	{
		id: "nine-sixteen",
		name: "9:16",
		aspect: 9 / 16,
		marginPct: 0,
		background: "#000000",
		borderPx: 0,
		borderColor: "#2a2a2a",
		longSide: 0,
		quality: 0.95,
	},
	{
		id: "four-three",
		name: "4:3",
		aspect: 4 / 3,
		marginPct: 0,
		background: "#000000",
		borderPx: 0,
		borderColor: "#2a2a2a",
		longSide: 0,
		quality: 0.95,
	},
	{
		id: "three-four",
		name: "3:4",
		aspect: 3 / 4,
		marginPct: 0,
		background: "#000000",
		borderPx: 0,
		borderColor: "#2a2a2a",
		longSide: 0,
		quality: 0.95,
	},
	{
		id: "three-two",
		name: "3:2",
		aspect: 3 / 2,
		marginPct: 0,
		background: "#000000",
		borderPx: 0,
		borderColor: "#2a2a2a",
		longSide: 0,
		quality: 0.95,
	},
	{
		id: "two-three",
		name: "2:3",
		aspect: 2 / 3,
		marginPct: 0,
		background: "#000000",
		borderPx: 0,
		borderColor: "#2a2a2a",
		longSide: 0,
		quality: 0.95,
	},
	{
		id: "square",
		name: "1:1",
		aspect: 1,
		marginPct: 0,
		background: "#000000",
		borderPx: 0,
		borderColor: "#2a2a2a",
		longSide: 0,
		quality: 0.95,
	},
];

/** ids shipped by the plugin, in menu order */
export const DEFAULT_PRESET_IDS = DEFAULT_PRESETS.map((preset) => preset.id);

/**
 * The preset actually used for a photo. Looks in the effective list, so a pack
 * preset resolves while the pack is on, and a stale id falls back to the first
 * entry instead of leaving the selector on `undefined`.
 */
export function getPreset(settings: CollectionCameraSettings, id: string): Preset {
	const presets = listPresets(settings);
	return presets.find((preset) => preset.id === id) ?? presets[0];
}

/**
 * The presets offered by the frame selector and by the settings dropdown.
 *
 * The optional box and cartridge pack is appended last and only while
 * `boxPresets` is on, so a user who photographs documents or cables keeps a short
 * menu. Pack presets that were stored by an earlier session are filtered out when
 * the toggle is off, which is why the pack is computed here rather than merged
 * into the stored array.
 */
export function listPresets(settings: CollectionCameraSettings): Preset[] {
	const stored = mergePresets(settings?.presets);
	return withPack(stored, settings?.boxPresets === true);
}

function finiteOr(value: unknown, fallback: number): number {
	return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

/**
 * Brings one stored preset into the shape the current renderer expects.
 *
 * A stored preset of a known id is replaced by the shipped definition, not merged
 * with it. That is deliberate: the shipped ones carry values that only made sense
 * while the renderer padded the canvas (`marginPct: 0.04`, `longSide: 2400`), and
 * keeping them would keep downscaling every photo or shrinking the crop for no
 * reason. A custom preset of an unknown id is preserved.
 */
export function normalizePreset(stored: unknown): Preset | null {
	if (!stored || typeof stored !== "object") return null;
	const source = stored as Record<string, unknown>;
	const id = typeof source.id === "string" ? source.id.trim() : "";
	if (!id) return null;

	const shipped = DEFAULT_PRESETS.find((preset) => preset.id === id);
	if (shipped) return { ...shipped };

	const name = typeof source.name === "string" && source.name.trim() ? source.name.trim() : id;
	return {
		id,
		name,
		aspect: clamp(finiteOr(source.aspect, 0), 0, 10),
		marginPct: clamp(finiteOr(source.marginPct, 0), 0, 0.45),
		background: typeof source.background === "string" ? source.background : "#000000",
		borderPx: Math.max(0, Math.round(finiteOr(source.borderPx, 0))),
		borderColor: typeof source.borderColor === "string" ? source.borderColor : "#2a2a2a",
		longSide: Math.max(0, Math.round(finiteOr(source.longSide, 0))),
		quality: clamp(finiteOr(source.quality, 0.95), 0.5, 1),
	};
}

/**
 * Merges stored presets with the shipped list.
 *
 * Shipped presets always come first and in their canonical order, so the frame
 * selector looks the same on every machine and a ratio added by an update simply
 * appears for an existing user. Custom presets keep their relative order after
 * them. A stored array of unknown shape falls back to the shipped list.
 *
 * The optional pack is not merged here: it is added by `listPresets`, so that
 * turning the toggle off really removes those entries instead of leaving stored
 * copies behind.
 */
export function mergePresets(stored: unknown): Preset[] {
	if (!Array.isArray(stored) || !stored.length) return DEFAULT_PRESETS.map((preset) => ({ ...preset }));

	const storedById = new Map<string, unknown>();
	for (const item of stored) {
		if (!item || typeof item !== "object") continue;
		const id = (item as Record<string, unknown>).id;
		if (typeof id !== "string" || !id) continue;
		if (storedById.has(id)) continue;
		storedById.set(id, item);
	}

	const merged: Preset[] = DEFAULT_PRESETS.map((preset) => ({ ...preset }));
	for (const [id, item] of storedById) {
		if (DEFAULT_PRESET_IDS.includes(id)) continue;
		const custom = normalizePreset(item);
		if (custom) merged.push(custom);
	}

	return merged;
}
