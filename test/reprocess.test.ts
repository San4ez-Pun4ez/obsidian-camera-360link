import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	baseNameWithoutExtension,
	buildRawIndex,
	extensionOf,
	MatchProbe,
	matchRawForPhoto,
	mimeForExtension,
	planReprocess,
} from "../src/reprocess";

/**
 * The matching half of the re-crop feature is pure string work, so it is asserted
 * here without a browser: how the raw folder is indexed, which raw belongs to a
 * photo, and what the plan looks like when some photos have no raw twin.
 *
 * The encoder at the bottom of the module needs a canvas and is covered by the
 * wiring check at the end of this file — the decision it makes (re-encode or write
 * as is) is the part that can silently break a note, so the rule is asserted as
 * documented behaviour rather than left to a live test.
 */

/** a processed photo of one note, as the vault reports it */
const PHOTO_1 = "Camera Captures/Collection/Game (2026-01-01 10-00-00) №1.jpg";
const PHOTO_2 = "Camera Captures/Collection/Game (2026-01-01 10-00-00) №2.jpg";
/** its raw twin, same base name, a different extension */
const RAW_1 = "Camera Captures/_raw/Collection/Game (2026-01-01 10-00-00) №1.png";
const RAW_2 = "Camera Captures/_raw/Collection/Game (2026-01-01 10-00-00) №2.png";

test("a base name drops the folder and the final extension", () => {
	assert.equal(baseNameWithoutExtension(PHOTO_1), "Game (2026-01-01 10-00-00) №1");
	assert.equal(baseNameWithoutExtension("Note.webp"), "Note");
	assert.equal(baseNameWithoutExtension("a/b\\c Note.jpg"), "c Note");
	assert.equal(baseNameWithoutExtension("no-extension"), "no-extension");
	assert.equal(baseNameWithoutExtension(""), "");
});

test("the extension is read from the last dot of the file name", () => {
	assert.equal(extensionOf(PHOTO_1), "jpg");
	assert.equal(extensionOf("Note.PNG"), "png");
	assert.equal(extensionOf("archive.tar.webp"), "webp");
	assert.equal(extensionOf("no-extension"), "");
	assert.equal(extensionOf("trailing."), "");
	assert.equal(extensionOf(""), "");
});

test("the raw folder is indexed by base name, whatever format each raw has", () => {
	const mixed = [
		"Camera Captures/_raw/Collection/Game №1.png",
		"Camera Captures/_raw/Collection/Game №2.webp",
		"Camera Captures/_raw/Collection/Game №3.jpg",
	];
	const index = buildRawIndex(mixed);

	assert.equal(index.byBase.size, 3);
	assert.equal(index.byBase.get("Game №1"), "Camera Captures/_raw/Collection/Game №1.png");
	assert.equal(index.byBase.get("Game №2"), "Camera Captures/_raw/Collection/Game №2.webp");
	assert.equal(index.byBase.get("Game №3"), "Camera Captures/_raw/Collection/Game №3.jpg");
});

test("junk in the raw list is skipped instead of producing empty keys", () => {
	const index = buildRawIndex(["", "   ", "Camera Captures/_raw/A.png"]);
	assert.equal(index.byBase.size, 1);
	assert.equal(index.byBase.has(""), false);
});

test("a photo finds its raw twin even when the extensions differ", () => {
	const index = buildRawIndex([RAW_1, RAW_2]);

	assert.equal(matchRawForPhoto(PHOTO_1, index), RAW_1);
	assert.equal(matchRawForPhoto(PHOTO_2, index), RAW_2);
	// the same lookup works for a re-render produced in another format
	assert.equal(
		matchRawForPhoto("Camera Captures/Collection/Game (2026-01-01 10-00-00) №1.webp", index),
		RAW_1,
	);
});

test("a photo without a raw twin answers null", () => {
	const index = buildRawIndex([RAW_1]);
	assert.equal(matchRawForPhoto(PHOTO_2, index), null);
	assert.equal(matchRawForPhoto("Camera Captures/Collection/Other №1.jpg", index), null);
	assert.equal(matchRawForPhoto(PHOTO_1, buildRawIndex([])), null);
});

test("a photo of another note never matches, even in the same folder", () => {
	// the captures folder is shared by every note of the platform
	const other = "Camera Captures/_raw/Collection/Tekken 3(J) №1.png";
	const index = buildRawIndex([other]);

	assert.equal(matchRawForPhoto(PHOTO_1, index), null);
	assert.equal(matchRawForPhoto("Camera Captures/Collection/Tekken 3(J) №1.jpg", index), other);
});

test("an empty or unknown input is not a crash", () => {
	assert.equal(matchRawForPhoto("", buildRawIndex([RAW_1])), null);
	assert.equal(matchRawForPhoto(PHOTO_1, { byBase: new Map<string, string>() }), null);
	const probe: MatchProbe = { missing: true };
	assert.equal(probe.missing, true);
});

test("the plan pairs every photo, keeps the order and counts the orphans", () => {
	const photos = [PHOTO_1, "Camera Captures/Collection/Game (2026-01-01 10-00-00) №2.jpg", "Camera Captures/Collection/Lost №3.jpg"];
	const plan = planReprocess(photos, [RAW_1]);

	assert.equal(plan.targets.length, 1);
	assert.deepEqual(plan.targets[0], { photo: PHOTO_1, raw: RAW_1 });
	assert.equal(plan.skippedNoRaw, 2, "two photos have no raw twin");
});

test("the plan preserves the order the caller passed", () => {
	const photos = [PHOTO_2, PHOTO_1];
	const plan = planReprocess(photos, [RAW_1, RAW_2]);

	assert.deepEqual(
		plan.targets.map((target) => target.photo),
		[PHOTO_2, PHOTO_1],
		"the caller already sorted by index; re-sorting would hide a change in that order",
	);
});

test("an empty photo list is an empty plan, not a failure", () => {
	const plan = planReprocess([], [RAW_1]);
	assert.deepEqual(plan, { targets: [], skippedNoRaw: 0 });
	assert.equal(planReprocess([PHOTO_1], []).skippedNoRaw, 1);
});

test("the MIME map covers the formats a photo may already carry", () => {
	assert.equal(mimeForExtension("png"), "image/png");
	assert.equal(mimeForExtension("PNG"), "image/png");
	assert.equal(mimeForExtension("webp"), "image/webp");
	assert.equal(mimeForExtension("jpg"), "image/jpeg");
	assert.equal(mimeForExtension("jpeg"), "image/jpeg");
	assert.equal(mimeForExtension("gif"), "");
	assert.equal(mimeForExtension(""), "");
});

// ---------------------------------------------------------------- wiring

const ROOT = process.cwd();

test("the command is registered and reads the preset that is active right now", () => {
	const main = readFileSync(join(ROOT, "src/main.ts"), "utf8");

	assert.ok(main.includes('id: "reprocess-note-photos"'), "the command id is missing");
	assert.ok(main.includes('name: this.t("cmd.reprocess")'), "the command name is not localized");
	assert.ok(
		main.includes("getPreset(this.settings, this.settings.presetId)"),
		"the preset must not be resolved again: the rule or memory already applied to presetId",
	);
	assert.ok(main.includes("provider.overwrite(target.photo"), "the photo is not written back at its own path");
	assert.ok(main.includes("bytesForExistingFile("), "the format of the file on disk is not respected");
	assert.ok(main.includes("provider.read(target.raw)"), "the raw original is not read");
	assert.ok(main.includes("listFiles(rawFolder("), "the raw folder is not scanned");
});

test("the reprocess path never writes to a raw file", () => {
	const main = readFileSync(join(ROOT, "src/main.ts"), "utf8");
	const start = main.indexOf("async reprocessNoteNow()");
	assert.ok(start > 0, "the command body is missing");
	const body = main.slice(start, main.indexOf("async insertNow()"));

	assert.equal(/overwrite\(\s*target\.raw/.test(body), false, "a raw original must never be overwritten");
	assert.equal(/write\(\s*target\.raw/.test(body), false, "a raw original must never be written");
});

test("the storage providers can read and overwrite", () => {
	const storage = readFileSync(join(ROOT, "src/storage/storage-provider.ts"), "utf8");

	assert.ok(storage.includes("read(path: string): Promise<ArrayBuffer>"), "the interface has no read");
	assert.ok(storage.includes("overwrite(path: string, data: ArrayBuffer): Promise<string>"), "no overwrite");
	assert.ok(storage.includes("vault.readBinary(file)"), "the vault read is missing");
	assert.ok(storage.includes("vault.modifyBinary(file, data)"), "the vault overwrite is missing");
	assert.ok(storage.includes("response.arrayBuffer"), "the WebDAV read is missing");
});

test("the new strings exist in both locales", () => {
	const i18n = readFileSync(join(ROOT, "src/i18n.ts"), "utf8");
	for (const key of [
		"cmd.reprocess",
		"notice.reprocessNoPhotos",
		"notice.reprocessDone",
		"notice.reprocessFailed",
	]) {
		const pattern = new RegExp('"' + key.replace(/\./g, "\\.") + '":', "g");
		assert.equal((i18n.match(pattern) ?? []).length, 2, key + " has to exist once per locale");
	}
});
