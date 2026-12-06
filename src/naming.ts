import { normalizePath } from "obsidian";
import { StorageProvider } from "./storage-provider";

/**
 * Characters Windows forbids in file names, plus the ones that break Obsidian
 * wikilinks ([ ] # | ^). Emoji are stripped as well: they are legal on disk but
 * unreadable in a link and awkward to type.
 *
 * Note the "#": it is legal on disk but breaks every wikilink embed, because
 * Obsidian reads `![[file#1.jpg]]` as "file, heading 1.jpg". File name templates
 * therefore cannot use it, and the default index separator is the numero sign.
 */
const ILLEGAL = /[<>:"/\\|?*\[\]#^\u0000-\u001F]/g;
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{1F000}-\u{1F02F}\u{2600}-\u{27BF}\u{FE0F}\u{2190}-\u{21FF}]/gu;

export function sanitizeName(input: string, maxLen = 110): string {
	let s = (input ?? "").replace(EMOJI, "").replace(ILLEGAL, "-");
	s = s.replace(/\s+/g, " ").trim();
	// Windows silently drops trailing dots and spaces, which makes the file
	// unreachable by the path that was just written.
	s = s.replace(/^[.\s-]+/, "").replace(/[.\s-]+$/, "");
	s = s.replace(/-{2,}/g, "-").replace(/\s*-\s*$/g, "").trim();
	if (s.length > maxLen) s = s.slice(0, maxLen).trim();
	return s || "untitled";
}

/**
 * Cyrillic and CJK are legal on disk and in wikilinks, so they are preserved.
 * Only length is constrained, to stay under the Windows 260 character path limit.
 */
export function sanitizePathSegment(input: string, maxLen = 60): string {
	return sanitizeName(input, maxLen);
}

function pad(n: number): string {
	return n < 10 ? "0" + n : String(n);
}

export function stampOf(d: Date): { date: string; time: string } {
	const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
	const time = `${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
	return { date, time };
}

export function buildBaseName(template: string, vars: Record<string, string>): string {
	let out = template || "{note} ({date} {time}) №{index}";
	for (const key of Object.keys(vars)) {
		out = out.split("{" + key + "}").join(vars[key]);
	}
	// an unfilled placeholder would leave braces in the file name
	out = out.replace(/\{[a-z]+\}/gi, "").replace(/\s*-\s*$/g, "").trim();
	return sanitizeName(out);
}

/**
 * Markers an index can follow. The numero sign survives sanitizing, "#" is kept
 * for files written by older versions or by a custom template, "(N)" covers the
 * common "name (1).jpg" convention, and a trailing "-N" is what the sanitizer
 * produced from "#{index}" before the template was repaired.
 */
const INDEX_PATTERNS: RegExp[] = [/№\s*(\d+)/g, /#(\d+)/g, /\((\d+)\)/g, /-(\d+)$/];

function maxIndexIn(text: string): number {
	let max = 0;
	for (const pattern of INDEX_PATTERNS) {
		pattern.lastIndex = 0;
		let match: RegExpExecArray | null;
		while ((match = pattern.exec(text)) !== null) {
			const value = Number(match[1]);
			if (Number.isFinite(value) && value > max) max = value;
		}
	}
	return max;
}

/**
 * Next per-note index in the target folder. Derived from the files already on
 * disk rather than from stored counters, so it survives restarts, manual
 * renames and syncing between machines.
 *
 * Only the part of the name after the note title is inspected, so digits inside
 * the title or inside a date stamp cannot be mistaken for an index.
 */
export function nextIndex(provider: StorageProvider, folderPath: string, noteBase: string): number {
	const basenames = provider.listBasenames(folderPath);
	if (!basenames.length) return 1;

	const needle = sanitizeName(noteBase);
	let max = 0;
	for (const basename of basenames) {
		const at = basename.indexOf(needle);
		if (at < 0) continue;
		const rest = basename.slice(at + needle.length);
		const value = maxIndexIn(rest);
		if (value > max) max = value;
	}
	return max + 1;
}

/**
 * Never overwrite silently. The upstream camera plugin did
 * `if (!fileExists) createBinary(...)` and still inserted the link, so a second
 * shot produced a broken embed and no file.
 */
export function uniquePath(provider: StorageProvider, folderPath: string, base: string, ext: string): string {
	const cleanBase = sanitizeName(base);
	const cleanExt = ext.startsWith(".") ? ext : "." + ext;
	let candidate = normalizePath((folderPath || "") + "/" + cleanBase + cleanExt);
	let i = 2;
	while (provider.exists(candidate)) {
		candidate = normalizePath((folderPath || "") + "/" + cleanBase + "-" + i + cleanExt);
		i += 1;
		if (i > 999) break;
	}
	return candidate;
}
