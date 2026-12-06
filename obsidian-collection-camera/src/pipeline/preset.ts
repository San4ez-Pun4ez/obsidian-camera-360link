import type { CollectionCameraSettings } from "../settings";

export interface Preset {
	id: string;
	name: string;
	/** canvas width / height: 1 square, 1.4 box front, 0.75 spine */
	aspect: number;
	/** padding around the subject as a fraction of the short side */
	marginPct: number;
	background: string;
	borderPx: number;
	borderColor: string;
	/** output long side in px */
	longSide: number;
	/** jpeg quality 0..1 */
	quality: number;
}

/**
 * A catalogue is only comparable if every item sits on the same canvas with the
 * same margins. Presets are applied at capture time, which is why the untouched
 * file is kept in _raw/: a preset change can be re-rendered over the whole
 * collection later.
 */
export const DEFAULT_PRESETS: Preset[] = [
	{
		id: "box-flat",
		name: "Коробка, 4:3",
		aspect: 4 / 3,
		marginPct: 0.06,
		background: "#111111",
		borderPx: 0,
		borderColor: "#2a2a2a",
		longSide: 2400,
		quality: 0.92,
	},
	{
		id: "box-square",
		name: "Коробка, квадрат",
		aspect: 1,
		marginPct: 0.06,
		background: "#111111",
		borderPx: 0,
		borderColor: "#2a2a2a",
		longSide: 2200,
		quality: 0.92,
	},
	{
		id: "jewel-square",
		name: "Jewel case, квадрат",
		aspect: 1,
		marginPct: 0.05,
		background: "#111111",
		borderPx: 0,
		borderColor: "#2a2a2a",
		longSide: 2000,
		quality: 0.92,
	},
	{
		id: "disc-square",
		name: "Носитель, квадрат",
		aspect: 1,
		marginPct: 0.03,
		background: "#0d0d0d",
		borderPx: 0,
		borderColor: "#2a2a2a",
		longSide: 2200,
		quality: 0.94,
	},
	{
		id: "cartridge",
		name: "Картридж, 4:3",
		aspect: 4 / 3,
		marginPct: 0.05,
		background: "#111111",
		borderPx: 0,
		borderColor: "#2a2a2a",
		longSide: 2200,
		quality: 0.92,
	},
];

export function getPreset(settings: CollectionCameraSettings, id: string): Preset {
	const presets = settings.presets && settings.presets.length ? settings.presets : DEFAULT_PRESETS;
	return presets.find((p) => p.id === id) ?? presets[0];
}
