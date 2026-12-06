import { test } from "node:test";
import { strict as assert } from "node:assert";
import { DEFAULT_SETTINGS, migrateSettings, repairTemplate, resolveGalleryHeading } from "../src/settings";

test("a stored template with a hash is repaired to the numero sign", () => {
	assert.equal(repairTemplate("{note} ({date} {time}) #{index}"), "{note} ({date} {time}) №{index}");
});

test("a stored template already using the numero sign is untouched", () => {
	const template = "{note} ({date} {time}) №{index}";
	assert.equal(repairTemplate(template), template);
});

test("the sanitizer artifact -{index} is repaired as well", () => {
	assert.equal(repairTemplate("{note} -{index}"), "{note} №{index}");
});

test("an empty or missing template falls back to the default", () => {
	assert.equal(repairTemplate(""), DEFAULT_SETTINGS.filenameTemplate);
	assert.equal(repairTemplate(undefined as unknown as string), DEFAULT_SETTINGS.filenameTemplate);
});

test("repair is idempotent", () => {
	const once = repairTemplate("{note} #{index}");
	const twice = repairTemplate(once);
	assert.equal(once, twice);
});

test("a custom template without an index is preserved", () => {
	const template = "{note} {date}";
	assert.equal(repairTemplate(template), template);
});

test("migrateSettings repairs the stored template instead of keeping it", () => {
	const stored = { filenameTemplate: "{note} ({date} {time}) #{index}", embedWidth: 250 };
	const migrated = migrateSettings(stored);
	assert.equal(migrated.filenameTemplate, "{note} ({date} {time}) №{index}");
	assert.equal(migrated.embedWidth, 250, "other stored values are kept");
});

test("migrateSettings supplies defaults for missing fields", () => {
	const migrated = migrateSettings({});
	assert.equal(migrated.photosFolder, DEFAULT_SETTINGS.photosFolder);
	assert.equal(migrated.imageFormat, DEFAULT_SETTINGS.imageFormat);
	assert.equal(migrated.diagnosticsIncludeVirtual, false);
	assert.equal(migrated.showGridOverlay, true);
	assert.equal(migrated.autoInsert, false);
	assert.equal(migrated.galleryHeading, "auto");
	assert.equal(migrated.autoStartCamera, true);
	assert.equal(migrated.autoStartOnFolder, false);
	assert.equal(migrated.autoStartFolders, "");
	assert.equal(migrated.autoStopOnLeave, false);
	assert.deepEqual(migrated.quickTags, []);
	assert.deepEqual(migrated.cameraPresets, []);
	assert.ok(migrated.presets.length > 0);
});

test("migrateSettings survives malformed stored arrays", () => {
	const migrated = migrateSettings({
		quickTags: "not an array",
		cameraPresets: null,
		presets: [],
	});
	assert.deepEqual(migrated.quickTags, []);
	assert.deepEqual(migrated.cameraPresets, []);
	assert.ok(migrated.presets.length > 0, "empty preset list is replaced by the defaults");
});

test("migrateSettings tolerates junk input", () => {
	const migrated = migrateSettings(null);
	assert.equal(migrated.filenameTemplate, DEFAULT_SETTINGS.filenameTemplate);
	const migrated2 = migrateSettings("garbage");
	assert.equal(migrated2.filenameTemplate, DEFAULT_SETTINGS.filenameTemplate);
});

test("a missing diagnostics toggle becomes false, not undefined", () => {
	const migrated = migrateSettings({ photosFolder: "Shots" });
	assert.equal(migrated.diagnosticsIncludeVirtual, false);
	assert.equal(typeof migrated.diagnosticsIncludeVirtual, "boolean");
});

test("a stored diagnostics toggle survives the migration", () => {
	assert.equal(migrateSettings({ diagnosticsIncludeVirtual: true }).diagnosticsIncludeVirtual, true);
});

test("a non-boolean diagnostics toggle is replaced by the default", () => {
	assert.equal(migrateSettings({ diagnosticsIncludeVirtual: "yes" }).diagnosticsIncludeVirtual, false);
});

test("a non-boolean virtual camera toggle is replaced by the default", () => {
	assert.equal(migrateSettings({ showVirtualCameras: 1 }).showVirtualCameras, false);
});

test("a stored grid toggle survives, a broken one falls back to enabled", () => {
	assert.equal(migrateSettings({ showGridOverlay: false }).showGridOverlay, false);
	assert.equal(migrateSettings({ showGridOverlay: "no" }).showGridOverlay, true);
});

test("a stored auto-insert toggle survives, a broken one falls back to disabled", () => {
	assert.equal(migrateSettings({ autoInsert: true }).autoInsert, true);
	assert.equal(migrateSettings({ autoInsert: "yes" }).autoInsert, false);
});

test("a non-string gallery heading falls back to the auto sentinel", () => {
	assert.equal(migrateSettings({ galleryHeading: 42 }).galleryHeading, "auto");
	assert.equal(migrateSettings({ galleryHeading: "## My Shots" }).galleryHeading, "## My Shots");
});

test("the gallery heading follows the interface language when set to auto", () => {
	const settings = { ...DEFAULT_SETTINGS, galleryHeading: "auto" };
	assert.equal(resolveGalleryHeading(settings, "en"), "## Gallery");
	assert.equal(resolveGalleryHeading(settings, "ru"), "## Галерея");
});

test("an empty gallery heading also resolves to the localized default", () => {
	const settings = { ...DEFAULT_SETTINGS, galleryHeading: "   " };
	assert.equal(resolveGalleryHeading(settings, "ru"), "## Галерея");
});

test("a custom gallery heading is returned as written", () => {
	const settings = { ...DEFAULT_SETTINGS, galleryHeading: "## Фото предмета" };
	assert.equal(resolveGalleryHeading(settings, "en"), "## Фото предмета");
});

test("the camera autostart toggle defaults to on and survives storage", () => {
	assert.equal(migrateSettings({}).autoStartCamera, true);
	assert.equal(migrateSettings({ autoStartCamera: false }).autoStartCamera, false);
	assert.equal(migrateSettings({ autoStartCamera: "no" }).autoStartCamera, true);
});

test("the folder autostart toggles default to off", () => {
	const migrated = migrateSettings({});
	assert.equal(migrated.autoStartOnFolder, false);
	assert.equal(migrated.autoStopOnLeave, false);
	assert.equal(migrateSettings({ autoStartOnFolder: true }).autoStartOnFolder, true);
	assert.equal(migrateSettings({ autoStopOnLeave: true }).autoStopOnLeave, true);
});

test("a non-string folder list falls back to empty", () => {
	assert.equal(migrateSettings({ autoStartFolders: 123 }).autoStartFolders, "");
	const list = "📦 Моя коллекция\nCamera Captures";
	assert.equal(migrateSettings({ autoStartFolders: list }).autoStartFolders, list);
});

test("a malformed grouping toggle is replaced by the default", () => {
	assert.equal(migrateSettings({ groupByParentFolder: "yes" }).groupByParentFolder, true);
	assert.equal(migrateSettings({ groupByParentFolder: false }).groupByParentFolder, false);
});
