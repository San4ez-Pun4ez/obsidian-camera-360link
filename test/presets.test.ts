import { test } from "node:test";
import { strict as assert } from "node:assert";
import {
	DEFAULT_PRESET_IDS,
	DEFAULT_PRESETS,
	getPreset,
	listPresets,
	mergePresets,
	normalizePreset,
} from "../src/pipeline/preset";
import { MAX_IMAGE_QUALITY, MIN_IMAGE_QUALITY, clampImageQuality, migrateSettings } from "../src/settings";
import { qualityFor } from "../src/pipeline/frame";

test("the shipped list covers every promised aspect", () => {
	assert.deepEqual(DEFAULT_PRESET_IDS, [
		"original",
		"sixteen-nine",
		"nine-sixteen",
		"four-three",
		"three-four",
		"three-two",
		"two-three",
		"square",
	]);
	const byId = new Map(DEFAULT_PRESETS.map((preset) => [preset.id, preset]));
	assert.equal(byId.get("nine-sixteen")?.aspect, 9 / 16);
	assert.equal(byId.get("three-four")?.aspect, 3 / 4);
	assert.equal(byId.get("three-two")?.aspect, 3 / 2);
	assert.equal(byId.get("two-three")?.aspect, 2 / 3);
	assert.equal(byId.get("square")?.aspect, 1);
});

test("every shipped preset crops at native resolution without a margin", () => {
	for (const preset of DEFAULT_PRESETS) {
		assert.equal(preset.marginPct, 0, preset.id + " adds no margin");
		assert.equal(preset.longSide, 0, preset.id + " is not downscaled");
	}
});

test("a stored list from 0.7.0 grows to the full set, in canonical order", () => {
	const stored = [
		{ id: "original", name: "Original", aspect: 0, longSide: 0 },
		{ id: "four-three", name: "4:3", aspect: 4 / 3, marginPct: 0.04, longSide: 2400 },
		{ id: "sixteen-nine", name: "16:9", aspect: 16 / 9, longSide: 2560 },
		{ id: "square", name: "1:1", aspect: 1, longSide: 2000 },
	];

	const merged = mergePresets(stored);
	assert.deepEqual(
		merged.map((preset) => preset.id),
		DEFAULT_PRESET_IDS,
		"the new ratios appear and the order is canonical",
	);

	const fourThree = merged.find((preset) => preset.id === "four-three");
	assert.ok(fourThree);
	assert.equal(fourThree.marginPct, 0, "the padding-era margin is dropped");
	assert.equal(fourThree.longSide, 0, "the padding-era long side is dropped");
});

test("custom presets survive the merge, after the shipped ones", () => {
	const merged = mergePresets([{ id: "mine", name: "Панорама", aspect: 3, longSide: 0 }]);
	assert.equal(merged.length, DEFAULT_PRESET_IDS.length + 1);
	assert.equal(merged[merged.length - 1].id, "mine");
	assert.equal(merged[merged.length - 1].name, "Панорама");
});

test("junk in the stored list is ignored", () => {
	assert.deepEqual(
		mergePresets(null).map((preset) => preset.id),
		DEFAULT_PRESET_IDS,
	);
	assert.deepEqual(
		mergePresets([]).map((preset) => preset.id),
		DEFAULT_PRESET_IDS,
	);
	assert.deepEqual(
		mergePresets([null, 42, "x", { name: "без id" }]).map((preset) => preset.id),
		DEFAULT_PRESET_IDS,
	);
});

test("a duplicate id is kept once", () => {
	const merged = mergePresets([
		{ id: "mine", name: "Первая", aspect: 2 },
		{ id: "mine", name: "Вторая", aspect: 3 },
	]);
	const customs = merged.filter((preset) => preset.id === "mine");
	assert.equal(customs.length, 1);
	assert.equal(customs[0].name, "Первая");
});

test("normalizePreset clamps nonsense values", () => {
	const preset = normalizePreset({ id: "custom", aspect: -3, marginPct: 5, quality: 4, longSide: -10 });
	assert.ok(preset);
	assert.equal(preset.aspect, 0);
	assert.equal(preset.marginPct, 0.45);
	assert.equal(preset.quality, 1);
	assert.equal(preset.longSide, 0);
	assert.equal(preset.name, "custom", "a missing name falls back to the id");
});

test("a shipped id is adopted from code, not from storage", () => {
	const preset = normalizePreset({ id: "four-three", name: "Обрезано", aspect: 1, longSide: 100 });
	assert.ok(preset);
	assert.equal(preset.name, "4:3");
	assert.equal(preset.aspect, 4 / 3);
	assert.equal(preset.longSide, 0);
});

test("getPreset falls back and listPresets never returns nothing", () => {
	const settings = { presets: DEFAULT_PRESETS } as any;
	assert.equal(getPreset(settings, "two-three").id, "two-three");
	assert.equal(getPreset(settings, "unknown").id, "original");
	assert.equal(listPresets({ presets: [] } as any).length, DEFAULT_PRESETS.length);
});

test("the quality slider is clamped into its supported band", () => {
	assert.equal(clampImageQuality(95), 95);
	assert.equal(clampImageQuality(10), MIN_IMAGE_QUALITY);
	assert.equal(clampImageQuality(1000), MAX_IMAGE_QUALITY);
	assert.equal(clampImageQuality("88"), 88);
	assert.equal(clampImageQuality(undefined), 95);
	assert.equal(clampImageQuality("junk"), 95);
});

test("migration adds the missing ratios and the quality default", () => {
	const migrated = migrateSettings({ presetId: "square", presets: [{ id: "square", aspect: 1 }] });
	assert.deepEqual(
		migrated.presets.map((preset) => preset.id),
		DEFAULT_PRESET_IDS,
	);
	assert.equal(migrated.imageQuality, 95);
	assert.equal(migrated.presetId, "square", "a valid selection survives");
});

test("a stored preset id that no longer exists falls back to the default", () => {
	const migrated = migrateSettings({ presetId: "удалённый", presets: [] });
	assert.equal(migrated.presetId, "original");
});

test("the global quality overrides the preset value", () => {
	const preset = DEFAULT_PRESETS[1];
	assert.equal(qualityFor("jpeg", preset, 80), 0.8);
	assert.equal(qualityFor("jpeg", preset, 100), 1);
	assert.equal(qualityFor("webp", preset, 70), 0.7);
	assert.equal(qualityFor("png", preset, 90), undefined, "PNG is lossless");
});

test("without an override the preset value is used, clamped", () => {
	const preset = { ...DEFAULT_PRESETS[1], quality: 0.92 };
	assert.equal(qualityFor("jpeg", preset), 0.92);
	const broken = { ...DEFAULT_PRESETS[1], quality: 5 };
	assert.equal(qualityFor("jpeg", broken), 1);
});
