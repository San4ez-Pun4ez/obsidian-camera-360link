import { test } from "node:test";
import { strict as assert } from "node:assert";
import { BOX_PRESET_IDS, BOX_PRESET_PACK, isPackPreset, withPack } from "../src/pipeline/preset-pack";
import { DEFAULT_PRESETS, getPreset, listPresets } from "../src/pipeline/preset";
import { migrateSettings } from "../src/settings";

const near = (actual: number, expected: number, tolerance = 0.0001) =>
	assert.ok(Math.abs(actual - expected) <= tolerance, actual + " is not near " + expected);

const byId = (id: string) => {
	const found = BOX_PRESET_PACK.find((preset) => preset.id === id);
	assert.ok(found, "pack preset " + id + " exists");
	return found as (typeof BOX_PRESET_PACK)[number];
};

test("the pack holds seven cases and six media presets", () => {
	assert.equal(BOX_PRESET_PACK.length, 13);
	assert.equal(BOX_PRESET_IDS.filter((id) => id.startsWith("box-")).length, 7);
	assert.equal(BOX_PRESET_IDS.filter((id) => id.startsWith("media-")).length, 6);
	assert.equal(new Set(BOX_PRESET_IDS).size, 13, "ids are unique");
});

test("every preset carries the exact proportions of the object", () => {
	near(byId("box-jewel").aspect, 142 / 125);
	near(byId("box-dvd").aspect, 135 / 190);
	near(byId("box-bluray").aspect, 135 / 171);
	near(byId("box-switch").aspect, 105 / 170);
	near(byId("box-longbox").aspect, 125 / 178);
	near(byId("box-retro").aspect, 180 / 126);
	near(byId("box-handheld").aspect, 126 / 126);
	near(byId("media-disc").aspect, 1);
	near(byId("media-n64").aspect, 115 / 70);
	near(byId("media-snes").aspect, 136 / 86);
	near(byId("media-megadrive").aspect, 108 / 68);
	near(byId("media-gba").aspect, 60 / 36);
	near(byId("media-gb").aspect, 58 / 65);
});

test("portrait cases are portrait and landscape boxes are landscape", () => {
	assert.ok(byId("box-dvd").aspect < 1);
	assert.ok(byId("box-bluray").aspect < 1);
	assert.ok(byId("box-switch").aspect < 1);
	assert.ok(byId("box-longbox").aspect < 1);
	assert.ok(byId("box-jewel").aspect > 1);
	assert.ok(byId("box-retro").aspect > 1);
	assert.ok(byId("media-gb").aspect < 1, "a GB cartridge is taller than wide");
});

test("the names carry the millimetres, as printed on the box", () => {
	assert.ok(byId("box-jewel").name.includes("142×125"));
	assert.ok(byId("box-dvd").name.includes("135×190"));
	assert.ok(byId("media-n64").name.includes("115×70"));
});

test("pack presets crop at native resolution without a margin", () => {
	for (const preset of BOX_PRESET_PACK) {
		assert.equal(preset.marginPct, 0, preset.id + " adds no margin");
		assert.equal(preset.longSide, 0, preset.id + " is not downscaled");
	}
});

test("isPackPreset recognises only pack ids", () => {
	assert.equal(isPackPreset("box-dvd"), true);
	assert.equal(isPackPreset("media-disc"), true);
	assert.equal(isPackPreset("four-three"), false);
	assert.equal(isPackPreset("original"), false);
});

test("withPack appends in order and skips what is already there", () => {
	const base = DEFAULT_PRESETS.slice(0, 2);
	const on = withPack(base, true);
	assert.equal(on.length, base.length + BOX_PRESET_PACK.length);
	assert.deepEqual(
		on.slice(0, base.length).map((preset) => preset.id),
		base.map((preset) => preset.id),
	);
	assert.deepEqual(
		on.slice(base.length).map((preset) => preset.id),
		BOX_PRESET_IDS,
	);

	const twice = withPack(on, true);
	assert.equal(twice.length, on.length, "pack presets are never duplicated");
});

test("withPack removes stored pack presets when the toggle is off", () => {
	const stored = [...DEFAULT_PRESETS, ...BOX_PRESET_PACK];
	const off = withPack(stored, false);
	assert.equal(off.length, DEFAULT_PRESETS.length);
	assert.ok(!off.some((preset) => isPackPreset(preset.id)));
});

test("the effective list follows the toggle", () => {
	const off = listPresets({} as any);
	const on = listPresets({ boxPresets: true } as any);
	assert.equal(off.length, DEFAULT_PRESETS.length);
	assert.equal(on.length, DEFAULT_PRESETS.length + BOX_PRESET_PACK.length);
	assert.ok(!off.some((preset) => isPackPreset(preset.id)));
	assert.ok(on.some((preset) => preset.id === "box-dvd"));
});

test("a custom preset survives next to the pack", () => {
	const list = listPresets({ presets: [{ id: "mine", name: "Mine", aspect: 2 }], boxPresets: true } as any);
	assert.equal(list.length, DEFAULT_PRESETS.length + BOX_PRESET_PACK.length + 1);
	assert.ok(list.some((preset) => preset.id === "mine"));
	assert.ok(list.some((preset) => preset.id === "box-dvd"));
});

test("getPreset resolves a pack preset only while the pack is on", () => {
	const on = { presets: DEFAULT_PRESETS, boxPresets: true } as any;
	assert.equal(getPreset(on, "box-dvd").id, "box-dvd");

	const off = { presets: DEFAULT_PRESETS, boxPresets: false } as any;
	assert.equal(getPreset(off, "box-dvd").id, "original", "falls back instead of returning undefined");
});

test("migration keeps a stale pack selection from breaking the selector", () => {
	const migrated = migrateSettings({ presetId: "box-dvd", boxPresets: false, presets: DEFAULT_PRESETS });
	assert.equal(migrated.presetId, "original");
	assert.equal(migrated.boxPresets, false);

	const enabled = migrateSettings({ presetId: "box-dvd", boxPresets: true, presets: DEFAULT_PRESETS });
	assert.equal(enabled.presetId, "box-dvd", "a valid pack selection survives when the pack is on");
});

test("the pack is off by default", () => {
	assert.equal(migrateSettings({}).boxPresets, false);
	assert.equal(migrateSettings({ boxPresets: "yes" }).boxPresets, false, "a non-boolean falls back");
});
