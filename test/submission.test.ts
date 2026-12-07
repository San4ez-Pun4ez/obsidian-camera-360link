import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * Submission gate for the community catalog.
 *
 * Every rule here was already broken once, in a way no unit test could catch:
 * the plugin id carried the word the catalog reserves, then a pair of digits it
 * does not allow, and the description lived outside any check at all. The rules
 * are cheap to test, so they are tested instead of remembered.
 */

const ROOT = process.cwd();

function readJson(path: string): any {
	return JSON.parse(readFileSync(join(ROOT, path), "utf8"));
}

function sourceFiles(dir: string): string[] {
	const out: string[] = [];
	for (const entry of readdirSync(dir)) {
		const full = join(dir, entry);
		if (statSync(full).isDirectory()) out.push(...sourceFiles(full));
		else if (entry.endsWith(".ts")) out.push(full);
	}
	return out;
}

const manifest = readJson("manifest.json");
const versions = readJson("versions.json");
const pkg = readJson("package.json");
const sources = sourceFiles(join(ROOT, "src"));

test("the plugin id is lowercase letters and hyphens only", () => {
	assert.match(manifest.id, /^[a-z]+(-[a-z]+)*$/, "id: " + manifest.id);
	assert.equal(/\d/.test(manifest.id), false, "a digit is not allowed in an id: " + manifest.id);
	assert.equal(manifest.id.includes("obsidian"), false, "the word obsidian is reserved: " + manifest.id);
	assert.equal(manifest.id.startsWith("-") || manifest.id.endsWith("-"), false, "no edge hyphen");
	assert.equal(manifest.id, "camera-link");
});

test("the description follows the catalog rules", () => {
	const description: string = manifest.description;
	assert.equal(typeof description, "string");
	assert.ok(description.length > 0, "the description is empty");
	assert.ok(description.length <= 250, "the description is " + description.length + " characters, the limit is 250");
	assert.equal(description.trim(), description, "leading or trailing whitespace");
	assert.ok(description.endsWith("."), "the description has to end with a period");
	assert.equal(
		// eslint-disable-next-line no-control-regex
		/[\u007f-\uffff]/.test(description),
		false,
		"the description has to be plain ASCII: no emoji, no curly quotes",
	);
	assert.equal(/^this is a plugin/i.test(description), false, "do not start with 'This is a plugin'");
	assert.equal(/obsidian/i.test(description), false, "the description does not need the app name");
});

test("the name keeps its display form", () => {
	assert.equal(manifest.name, "Camera 360Link");
	assert.equal(manifest.isDesktopOnly, true, "getUserMedia is a desktop feature");
	assert.ok(manifest.author && manifest.authorUrl, "author and authorUrl are required");
});

test("manifest, package and versions agree", () => {
	assert.equal(pkg.version, manifest.version);
	assert.equal(versions[manifest.version], manifest.minAppVersion);
});

test("every released version is listed with a compatible app version", () => {
	for (const [version, appVersion] of Object.entries(versions)) {
		assert.match(version, /^\d+\.\d+\.\d+$/, "bad version key: " + version);
		assert.match(String(appVersion), /^\d+\.\d+\.\d+$/, "bad app version for " + version);
	}
});

test("no source file hardcodes a plugin id", () => {
	const ids = [/(["'`])obsidian-camera-360link\1/, /(["'`])camera-360link\1/];
	const offenders: string[] = [];

	for (const file of sources) {
		const text = readFileSync(file, "utf8");
		if (ids.some((pattern) => pattern.test(text))) offenders.push(file.slice(ROOT.length + 1));
	}

	assert.deepEqual(offenders, [], "these files still carry a plugin id: " + offenders.join(", "));
});

test("no source file uses innerHTML or an internal plugin registry", () => {
	const forbidden = [/innerHTML/, /\bapp\.plugins\b/];
	const offenders: string[] = [];

	for (const file of sources) {
		const text = readFileSync(file, "utf8");
		if (forbidden.some((pattern) => pattern.test(text))) offenders.push(file.slice(ROOT.length + 1));
	}

	assert.deepEqual(offenders, [], "these files use a rejected API: " + offenders.join(", "));
});

test("the license file is the MIT text", () => {
	const license = readFileSync(join(ROOT, "LICENSE"), "utf8");
	assert.ok(license.startsWith("MIT License"), "LICENSE does not start with 'MIT License'");
	assert.ok(/Permission is hereby granted, free of charge/.test(license));
});
