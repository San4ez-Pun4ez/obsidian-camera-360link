import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * Submission gate for the community catalog.
 *
 * Every rule here was already broken once, in a way no ordinary unit test could
 * catch: the plugin id carried the word the catalog reserves, then a pair of
 * digits it does not allow, the description lived outside any check at all, and
 * several releases in a row drew warnings from the reviewer for API usage,
 * typing or styling. The rules are cheap to test, so they are tested instead of
 * remembered.
 *
 * The source scans look at **code lines only**: a comment that names a rejected
 * API to explain why it is not used is documentation, and failing on it would
 * punish exactly the comments that keep the next reader from bringing the API
 * back. Block-comment lines (`* …`, `/* …`) and `// …` lines are skipped, and an
 * inline trailing comment is left in place, so an actual call can never hide.
 *
 * The one deliberate exception is the `navigator` check on the diagnostics
 * report, which uses the raw file text: the reviewer reads that file by name, so
 * not even a comment there may mention the object.
 *
 * Development versions carry a prerelease suffix (`0.8.0-dev`). The catalog only
 * ever sees release versions, so the suffix is allowed in the manifest and the
 * package but **never** in `versions.json`: that table maps released versions to
 * app versions, and a `-dev` entry there would leak an unreleased build to users.
 */

const ROOT = process.cwd();

/**
 * The oldest app the code is allowed to require.
 *
 * `getLanguage()` is the newest API in use and it is newer than 1.8.0, which the
 * reviewer flagged on `src/main.ts` as `obsidianmd/no-unsupported-api`. The
 * typings carry no `@since` for it, so the floor is taken from the app release the
 * plugin is verified against: 1.9.0 is the first stable that certainly ships it.
 * Every older release keeps its own floor through `versions.json`.
 */
const REQUIRED_MIN_APP = "1.9.0";

/** APIs whose app version matters, so a regression is caught by name */
const VERSION_SENSITIVE_APIS = ["getLanguage", "setHeading", "setCssStyles", "trashFile"];

/** `1.2.3` or `1.2.3-dev`, nothing else */
const VERSION_RE = /^\d+\.\d+\.\d+(-[a-z0-9]+(\.[a-z0-9]+)*)?$/;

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

function readCode(path: string): string {
	return codeLines(readFileSync(join(ROOT, path), "utf8")).join("\n");
}

function offendersIn(patterns: RegExp[]): string[] {
	const offenders: string[] = [];
	for (const file of sourceFiles(join(ROOT, "src"))) {
		const code = codeLines(readFileSync(file, "utf8")).join("\n");
		if (patterns.some((pattern) => pattern.test(code))) offenders.push(file.slice(ROOT.length + 1));
	}
	return offenders;
}

/** "1.9.0" -> 1009000, so versions can be compared without a dependency */
function versionValue(version: string): number {
	const [major, minor, patch] = String(version).split("-")[0].split(".").map((part) => Number(part) || 0);
	return major * 1000000 + minor * 1000 + patch;
}

const manifest = readJson("manifest.json");
const versions = readJson("versions.json");
const pkg = readJson("package.json");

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

test("the version is semver with an optional prerelease suffix", () => {
	assert.match(manifest.version, VERSION_RE, "manifest version: " + manifest.version);
	assert.match(pkg.version, VERSION_RE, "package version: " + pkg.version);
	assert.equal(pkg.version, manifest.version, "manifest.json and package.json disagree");
});

test("a release version is listed in versions.json with its app floor", () => {
	const prerelease = manifest.version.includes("-");
	if (prerelease) {
		// an unreleased build must not appear in the table the catalog reads
		assert.equal(
			versions[manifest.version],
			undefined,
			"a prerelease must not be listed in versions.json: " + manifest.version,
		);
		return;
	}
	assert.equal(versions[manifest.version], manifest.minAppVersion);
});

test("versions.json holds released versions only", () => {
	for (const version of Object.keys(versions)) {
		assert.match(version, /^\d+\.\d+\.\d+$/, "versions.json must list release versions, not " + version);
	}
});

test("minAppVersion is high enough for the APIs in use", () => {
	assert.ok(
		versionValue(manifest.minAppVersion) >= versionValue(REQUIRED_MIN_APP),
		"minAppVersion is " +
			manifest.minAppVersion +
			", the code needs at least " +
			REQUIRED_MIN_APP +
			": getLanguage() is newer than 1.8.0 and the reviewer checks every call against the declared floor",
	);
});

test("every version-sensitive API stays covered by one floor", () => {
	const used: string[] = [];
	for (const file of sourceFiles(join(ROOT, "src"))) {
		const code = codeLines(readFileSync(file, "utf8")).join("\n");
		for (const api of VERSION_SENSITIVE_APIS) {
			if (new RegExp("\\b" + api + "\\s*\\(").test(code)) used.push(api);
		}
	}
	// guards the constant above: adding a newer API has to move the floor with it
	assert.ok(used.includes("getLanguage"), "getLanguage() is expected to be in use, the floor is built around it");
	assert.ok(
		versionValue(manifest.minAppVersion) >= versionValue(REQUIRED_MIN_APP),
		"the declared floor no longer covers " + used.join(", "),
	);
});

test("every released version is listed with a compatible app version", () => {
	for (const [version, appVersion] of Object.entries(versions)) {
		assert.match(version, /^\d+\.\d+\.\d+$/, "bad version key: " + version);
		assert.match(String(appVersion), /^\d+\.\d+\.\d+$/, "bad app version for " + version);
	}
});

test("no source file hardcodes a plugin id", () => {
	const offenders = offendersIn([/(["'`])obsidian-camera-360link\1/, /(["'`])camera-360link\1/]);
	assert.deepEqual(offenders, [], "these files still carry a plugin id: " + offenders.join(", "));
});

test("no source file uses innerHTML or an internal plugin registry", () => {
	const offenders = offendersIn([/\binnerHTML\b/, /\bapp\.plugins\b/]);
	assert.deepEqual(offenders, [], "these files call a rejected API: " + offenders.join(", "));
});

test("no source file declares or casts to any", () => {
	// no-explicit-any and the no-unsafe-* family: an escape hatch is a warning now
	// and an error on the next pass of the reviewer
	const offenders = offendersIn([/:\s*any\b/, /\bas\s+any\b/, /<any>/, /\bany\[\]/]);
	assert.deepEqual(
		offenders,
		[],
		"these files still use any, declare an interface or a type guard instead: " + offenders.join(", "),
	);
});

test("the settings migration narrows the stored value instead of asserting it", () => {
	// no-unnecessary-type-assertion: `Object.assign` needs no cast
	const code = readCode("src/settings.ts");
	assert.equal(
		/as\s+Partial<CollectionCameraSettings>/.test(code),
		false,
		"read stored settings through Object.assign instead of asserting the type",
	);
});

test("no source file stores a method reference instead of calling it", () => {
	// @typescript-eslint/unbound-method: a method saved into a variable loses its
	// `this`, so `const fn: () => string = view.getMode` is rejected here
	const offenders = offendersIn([/const\s+\w+\s*:[^=\n]*=\s*\w+\.\w+\s*;/]);
	assert.deepEqual(
		offenders,
		[],
		"call the method through its object instead of storing the reference: " + offenders.join(", "),
	);
});

test("no source file detects the platform through navigator", () => {
	const offenders = offendersIn([
		/\bnavigator\.userAgent\b/,
		/\bnavigator\.platform\b/,
		/\bnavigator\.language\b/,
		/\bnavigator\.oscpu\b/,
	]);
	assert.deepEqual(
		offenders,
		[],
		"use Platform from 'obsidian' instead of navigator: " + offenders.join(", "),
	);
});

test("the diagnostics report does not mention navigator at all", () => {
	// the reviewer points at this file by name, so even a comment is a risk:
	// the constraint list comes from capture/media.ts
	const text = readFileSync(join(ROOT, "src/diagnostics.ts"), "utf8");
	assert.equal(/navigator/i.test(text), false, "src/diagnostics.ts still contains the word navigator");
});

test("no source file reads the interface language from localStorage", () => {
	const offenders = offendersIn([/\blocalStorage\b/, /\bsessionStorage\b/]);
	assert.deepEqual(
		offenders,
		[],
		"use getLanguage() from 'obsidian' instead: " + offenders.join(", "),
	);
});

test("no source file creates elements through document.createElement", () => {
	const offenders = offendersIn([/\bdocument\.createElement\b/, /\bdocument\.createElementNS\b/]);
	assert.deepEqual(offenders, [], "use createEl()/createDiv() instead: " + offenders.join(", "));
});

test("no source file builds a span or a div with the generic helper", () => {
	// createSpan() and createDiv() are the documented helpers for these two tags
	const offenders = offendersIn([/createEl\(\s*["'`](span|div)["'`]/]);
	assert.deepEqual(
		offenders,
		[],
		"use createSpan()/createDiv() instead of createEl() for them: " + offenders.join(", "),
	);
});

test("no source file trashes a file through the deprecated vault API", () => {
	const offenders = offendersIn([/\bvault\.trash\b/]);
	assert.deepEqual(
		offenders,
		[],
		"use app.fileManager.trashFile() instead: " + offenders.join(", "),
	);
});

test("no source file assigns a style property directly", () => {
	// obsidianmd/no-static-styles-assignment: static styles belong in styles.css,
	// runtime values go through setCssStyles() / setCssProps()
	const offenders = offendersIn([/\.style\.[A-Za-z]+\s*=(?!=)/]);
	assert.deepEqual(
		offenders,
		[],
		"these files assign a style property instead of a class or setCssStyles(): " + offenders.join(", "),
	);
});

test("no source file builds html headings or sets a static style attribute", () => {
	const offenders = offendersIn([/createEl\(\s*["'`]h[1-6]/i, /setAttr\(\s*["'`]style["'`]/]);
	assert.deepEqual(
		offenders,
		[],
		"headings go through Setting.setHeading(), styles through classes: " + offenders.join(", "),
	);
});

test("the settings tab has real headings, not raw html", () => {
	const code = readCode("src/ui/SettingsTab.ts");
	assert.equal(
		/createEl\(\s*["'`]h[1-6]/i.test(code),
		false,
		"section headings go through new Setting(el).setName(...).setHeading()",
	);
	assert.ok(code.includes(".setHeading()"), "the settings tab has no headings at all, which cannot be right");
});

test("the settings tab does not use the deprecated slider tooltip", () => {
	const code = readCode("src/ui/SettingsTab.ts");
	assert.equal(
		code.includes(".setDynamicTooltip("),
		false,
		"setDynamicTooltip() is deprecated, the slider shows its value on its own",
	);
});

test("no source file hands a Promise to a void callback slot", () => {
	// addEventListener and DOM handlers expect no return value; an async callback
	// therefore has to be wrapped in `void` or a synchronous arrow
	const offenders = offendersIn([
		/addEventListener\(\s*["'`][a-z]+["'`]\s*,\s*async\b/,
		/setTimeout\(\s*async\b/,
		/setInterval\(\s*async\b/,
	]);
	assert.deepEqual(offenders, [], "wrap the call in a sync handler instead: " + offenders.join(", "));
});

test("the bundler does not depend on the builtin-modules package", () => {
	const config = readFileSync(join(ROOT, "esbuild.config.mjs"), "utf8");
	assert.equal(/from\s+["']builtin-modules["']/.test(config), false, "import builtinModules from node:module");
	assert.ok(/from\s+["']node:module["']/.test(config), "the esbuild config should import node:module");
	assert.equal(
		Object.keys(pkg.devDependencies ?? {}).includes("builtin-modules"),
		false,
		"builtin-modules is no longer needed as a devDependency",
	);
});

test("no release or tag is created outside a push to main", () => {
	// the catalog review runs on main, and a dev build must never publish anything
	const workflow = readFileSync(join(ROOT, ".github/workflows/build.yml"), "utf8");
	const guard = "github.ref == 'refs/heads/main' && github.event_name == 'push'";

	for (const action of ["softprops/action-gh-release", "actions/attest-build-provenance"]) {
		const at = workflow.indexOf(action);
		assert.ok(at > 0, action + " is missing from the workflow");
		// the `if:` of a step sits a few lines above its `uses:`
		const before = workflow.slice(Math.max(0, at - 400), at);
		const lastIf = before.lastIndexOf("if:");
		assert.ok(lastIf >= 0, action + " has no if: guard");
		const condition = before.slice(lastIf);
		assert.ok(
			condition.includes(guard),
			action + " must be guarded by `" + guard + "`, found: " + condition.split("\n")[0],
		);
	}
});

test("the dev build is uploaded as its own artifact", () => {
	const workflow = readFileSync(join(ROOT, ".github/workflows/build.yml"), "utf8");
	assert.ok(workflow.includes("camera-link-dev-build"), "the dev artifact name is missing");
	assert.ok(
		/name:\s*camera-link-dev-build/.test(workflow),
		"the dev artifact needs the name camera-link-dev-build",
	);
	assert.ok(
		workflow.includes("refs/heads/dev"),
		"the dev artifact has to be guarded by a refs/heads/dev condition",
	);
});

test("the license file is the MIT text", () => {
	const license = readFileSync(join(ROOT, "LICENSE"), "utf8");
	assert.ok(license.startsWith("MIT License"), "LICENSE does not start with 'MIT License'");
	assert.ok(/Permission is hereby granted, free of charge/.test(license));
});
