import type { Preset } from "./preset";

/**
 * An optional preset pack for photographing physical media.
 *
 * The base list holds generic ratios, which is what most notes need. A collection
 * of boxes and cartridges needs the exact proportions of the object instead: a
 * jewel case is 142×125 mm, a DVD case 135×190 mm, and framing them with a
 * generic 4:3 always leaves a strip of the table in the photo.
 *
 * The pack is a setting, off by default, so the frame selector of an ordinary
 * user stays four-to-eight entries long instead of twenty.
 *
 * `aspect` is width / height of the physical object as seen from above. All of
 * them crop at native resolution: `longSide: 0`, `marginPct: 0`, no background.
 */

function box(id: string, name: string, widthMm: number, heightMm: number): Preset {
	return {
		id: "box-" + id,
		name,
		aspect: widthMm / heightMm,
		marginPct: 0,
		background: "#000000",
		borderPx: 0,
		borderColor: "#2a2a2a",
		longSide: 0,
		quality: 0.95,
	};
}

function media(id: string, name: string, widthMm: number, heightMm: number): Preset {
	return {
		id: "media-" + id,
		name,
		aspect: widthMm / heightMm,
		marginPct: 0,
		background: "#000000",
		borderPx: 0,
		borderColor: "#2a2a2a",
		longSide: 0,
		quality: 0.95,
	};
}

export const BOX_PRESET_PACK: Preset[] = [
	// cases, 4th to 9th generation
	box("jewel", "Jewel Case (PS1/Saturn/DC — 142×125 мм)", 142, 125),
	box("dvd", "DVD Case (PS2/Xbox/Wii — 135×190 мм)", 135, 190),
	box("bluray", "Blu-ray Case (PS3/PS4/PS5/Xbox One — 135×171 мм)", 135, 171),
	box("switch", "Switch Case (105×170 мм)", 105, 170),
	box("longbox", "Longbox / Mega Drive Box (125×178 мм)", 125, 178),
	box("retro", "Retro Box (SNES/N64 — 180×126 мм)", 180, 126),
	box("handheld", "Handheld Box (GB/GBA/DS/3DS — 126×126 / 137×124 мм)", 126, 126),

	// the media themselves
	media("disc", "Optical Disc (CD/DVD/BD — 1:1)", 1, 1),
	media("n64", "Cartridge N64 (115×70 мм)", 115, 70),
	media("snes", "Cartridge SNES/SFC (136×86 мм)", 136, 86),
	media("megadrive", "Cartridge Mega Drive (108×68 мм)", 108, 68),
	media("gba", "Cartridge GBA (60×36 мм)", 60, 36),
	media("gb", "Cartridge GB/GBC (58×65 мм)", 58, 65),
];

export const BOX_PRESET_IDS: string[] = BOX_PRESET_PACK.map((preset) => preset.id);

/** true for a preset that only exists while the pack is enabled */
export function isPackPreset(id: string): boolean {
	return BOX_PRESET_IDS.includes(id);
}

/**
 * The pack appended to a base list, in canonical order, skipping anything already
 * present. Presets are compared by id, so a stored copy of a pack preset can
 * never appear twice.
 */
export function withPack(base: Preset[], enabled: boolean): Preset[] {
	const withoutPack = base.filter((preset) => !isPackPreset(preset.id));
	if (!enabled) return withoutPack;
	const have = new Set(withoutPack.map((preset) => preset.id));
	return [...withoutPack, ...BOX_PRESET_PACK.filter((preset) => !have.has(preset.id))];
}
