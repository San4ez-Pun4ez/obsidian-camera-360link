import { App, normalizePath } from "obsidian";

/**
 * Characters Windows forbids in file names, plus the ones that break Obsidian
 * wikilinks ([ ] # | ^). Emoji are stripped too: they are legal on disk but
 * unreadable in a link and a nightmare to type.
 */
const ILLEGAL = /[<>:"/\\|?*\[\]#^\u0000-\u001F]/g;
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{1F000}-\u{1F02F}\u{2600}-\u{27BF}\u{FE0F}\u{2190}-\u{21FF}]/gu;

export function sanitizeName(input: string, maxLen = 110): string {
	let s = (input ?? "").replace(EMOJI, "").replace(ILLEGAL, "-");
	s = s.replace(/\s+/g, " ").trim();
	// Windows silently drops trailing dots and spaces, which makes the file
	// unreachable by the path Obsidian just wrote.
	s = s.replace(/^[.\s-]+/, "").replace(/[.\s-]+$/, "");
	s = s.replace(/-{2,}/g, "-").replace(/\s*-\s*$/g, "").trim();
	if (s.length > maxLen) s = s.slice(0, maxLen).trim();
	return s || "untitled";
}

/**
 * Cyrillic and CJK are legal on disk and in wikilinks, so they are preserved.
 * Only length is a real constraint: the whole path must stay under the Windows
 * limit of 260 characters, hence the default maxLen above.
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
	let out = template || "{title} ({date} {time})";
	for (const key of Object.keys(vars)) {
		out = out.split("{" + key + "}").join(vars[key]);
	}
	// an unfilled placeholder would leave braces in the file name
	out = out.replace(/\{[a-z]+\}/gi, "").replace(/\s*-\s*$/g, "").trim();
	return sanitizeName(out);
}

/**
 * Never overwrite silently. The upstream camera plugin did
 * `if (!fileExists) createBinary(...)` and still inserted the link, so a second
 * shot within the same second produced a broken embed and no file.
 */
export async function uniquePath(app: App, folderPath: string, base: string, ext: string): Promise<string> {
	const cleanBase = sanitizeName(base);
	let candidate = normalizePath(folderPath + "/" + cleanBase + ext);
	let i = 2;
	while (app.vault.getAbstractFileByPath(candidate)) {
		candidate = normalizePath(folderPath + "/" + cleanBase + "-" + i + ext);
		i += 1;
		if (i > 999) break;
	}
	return candidate;
}
