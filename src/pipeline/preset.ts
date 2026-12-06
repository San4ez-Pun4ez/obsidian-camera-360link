import type { CollectionCameraSettings } from "../settings";

export interface Preset {
	id: string;
	/** display name, identical in both languages (Original, 4:3, 16:9, 1:1) */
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
	/** jpeg quality 0..1 */
	quality: number;
}

/**
 * Framing presets are applied at capture time, which is why the untouched file is
 * also kept in the raw folder: a preset change can be re-rendered later.
 *
 * `longSide: 0` is deliberate. The canvas now takes the size of the crop region,
 * so a 4:3 preset on a 3840×2160 capture produces 2880×2160 of real pixels
 * instead of a downscaled 2400×1800 or a padded 3840×2160. Scaling down to a
 * round number only threw detail away.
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
		id: "four-three",
		name: "4:3",
		aspect: 4 / 3,
		marginPct: 0,
		background: "#000000",
		borderPx: 0,
		borderColor: "#2a2a2a",
		longSide: 0,
		quality: 0.92,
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
		quality: 0.92,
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
		quality: 0.92,
	},
];

export function getPreset(settings: CollectionCameraSettings, id: string): Preset {
	const presets = settings.presets && settings.presets.length ? settings.presets : DEFAULT_PRESETS;
	return presets.find((preset) => preset.id === id) ?? presets[0];
}

/** presets that actually crop, used to build the selector in the capture panel */
export function listPresets(settings: CollectionCameraSettings): Preset[] {
	return settings.presets && settings.presets.length ? settings.presets : DEFAULT_PRESETS;
}
