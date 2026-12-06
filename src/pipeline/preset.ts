import type { CollectionCameraSettings } from "../settings";

export interface Preset {
	id: string;
	/** display name, identical in both languages (Original, 4:3, 16:9, 1:1) */
	name: string;
	/** canvas width / height; 0 means keep the capture untouched */
	aspect: number;
	/** padding around the image as a fraction of the short side */
	marginPct: number;
	background: string;
	borderPx: number;
	borderColor: string;
	/** output long side in px; 0 with aspect 0 means no resize */
	longSide: number;
	/** jpeg quality 0..1 */
	quality: number;
}

/**
 * Framing presets are applied at capture time, which is why the untouched file is
 * also kept in the raw folder: a preset change can be re-rendered later.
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
		marginPct: 0.04,
		background: "#111111",
		borderPx: 0,
		borderColor: "#2a2a2a",
		longSide: 2400,
		quality: 0.92,
	},
	{
		id: "sixteen-nine",
		name: "16:9",
		aspect: 16 / 9,
		marginPct: 0.04,
		background: "#111111",
		borderPx: 0,
		borderColor: "#2a2a2a",
		longSide: 2560,
		quality: 0.92,
	},
	{
		id: "square",
		name: "1:1",
		aspect: 1,
		marginPct: 0.04,
		background: "#111111",
		borderPx: 0,
		borderColor: "#2a2a2a",
		longSide: 2000,
		quality: 0.92,
	},
];

export function getPreset(settings: CollectionCameraSettings, id: string): Preset {
	const presets = settings.presets && settings.presets.length ? settings.presets : DEFAULT_PRESETS;
	return presets.find((preset) => preset.id === id) ?? presets[0];
}
