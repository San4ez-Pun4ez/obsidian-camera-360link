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
 *
 * The source scans look at **code lines only**: a comment that names a rejected
 * API to explain why it is not used is documentation, and failing on it would
 * punish exactly the comments that keep the next reader from bringing the API
 * back. Block-comment lines (`* …`, `/* …`) and `// …` lines are skipped, and an
 * inline trailing comment is left in place, so an actual call can never hide.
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

/** the file without whole-line comments, one string per remaining line */
function codeLines(text: string): string[] {
	return text.split("\n").filter((line) => {
		const trimmed = line.trim();
		if (trimmed.startsWith("//")) return false;
		if (trimmed.startsWith("*")) return false;
		if (trimmed.startsWith("/*")) return false;
		return true;
	});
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
		const code = codeLines(readFileSync(file, "utf8")).join("\n");
		if (ids.some((pattern) => pattern.test(code))) offenders.push(file.slice(ROOT.length + 1));
	}

	assert.deepEqual(offenders, [], "these files still carry a plugin id: " + offenders.join(", "));
});

test("no source file uses innerHTML or an internal plugin registry", () => {
	const forbidden = [/\binnerHTML\b/, /\bapp\.plugins\b/];
	const offenders: string[] = [];

	for (const file of sources) {
		const code = codeLines(readFileSync(file, "utf8")).join("\n");
		if (forbidden.some((pattern) => pattern.test(code))) offenders.push(file.slice(ROOT.length + 1));
	}

	assert.deepEqual(offenders, [], "these files call a rejected API: " + offenders.join(", "));
});

test("the license file is the MIT text", () => {
	const license = readFileSync(join(ROOT, "LICENSE"), "utf8");
	assert.ok(license.startsWith("MIT License"), "LICENSE does not start with 'MIT License'");
	assert.ok(/Permission is hereby granted, free of charge/.test(license));
});
