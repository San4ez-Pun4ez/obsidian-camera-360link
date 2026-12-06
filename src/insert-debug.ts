/**
 * Diagnostics for the insertion path. Pure, no Obsidian imports, so the report
 * format is covered by test/insert-debug.test.ts.
 *
 * Insertion has several places where it can fail without saying anything: the
 * target may not resolve (no view, no preferred note), the gallery heading may
 * not match the note, the plan may come back empty, the editor may accept a
 * `replaceRange` and change nothing, or the editor buffer may take the change
 * while the file on disk keeps its old text.
 *
 * The last case is the one that cost the most: the buffer reported 719 chars and
 * the note stayed at 640, so the plugin claimed success while the gallery was
 * empty. The report therefore prints the buffer and the file as separate
 * numbers, and calls the attempt a failure unless the FILE contains the embed.
 */

export const DEBUG_FILE = "Camera 360Link Insert Debug.md";

/** records one decision of an insertion attempt */
export type TraceFn = (step: string, value?: string) => void;

export interface TraceEntry {
	step: string;
	value: string;
}

export interface Trace {
	entries: TraceEntry[];
	add: TraceFn;
}

/** a fresh collector; the `add` method is what callers pass around as a TraceFn */
export function createTrace(): Trace {
	const entries: TraceEntry[] = [];
	const add: TraceFn = (step, value = "") => {
		entries.push({ step, value: String(value) });
	};
	return { entries, add };
}

/**
 * The last `count` lines of a text. The gallery lives at the end of a note, so
 * the tail is where the change has to appear; dumping a long note in full would
 * only bury it.
 */
export function tailOf(text: string, count = 40): string {
	const lines = (text ?? "").split("\n");
	if (lines.length <= count) return lines.join("\n");
	return lines.slice(lines.length - count).join("\n");
}

/**
 * Every heading line of a note. A gallery heading that does not match the note
 * shows up here immediately, which is the most common mismatch with emoji and
 * custom headings in frontmatter-driven notes.
 */
export function headingsOf(text: string): string[] {
	return (text ?? "").split("\n").filter((line) => /^#{1,6}\s+\S/.test(line));
}

/**
 * A fence longer than any run of backticks inside the text, so a note that itself
 * contains code blocks cannot break out of the dump and garble the report.
 */
export function fenceFor(text: string): string {
	let longest = 0;
	let run = 0;
	for (const ch of text ?? "") {
		if (ch === "`") {
			run += 1;
			if (run > longest) longest = run;
		} else {
			run = 0;
		}
	}
	return "`".repeat(Math.max(3, longest + 1));
}

export function codeBlock(text: string, lang = ""): string {
	const fence = fenceFor(text);
	return fence + lang + "\n" + (text ?? "") + "\n" + fence;
}

export interface DebugShotInfo {
	finalPath: string;
	rawPath: string;
	noteTitle: string;
	folder: string;
}

export interface DebugPlanInfo {
	/** callout, section or created */
	mode: string;
	line: number;
	ch: number;
	text: string;
}

export interface DebugInput {
	version: string;
	/** ISO stamp of the attempt */
	at: string;
	/** one line: what happened in the end */
	outcome: string;
	/** whether the note FILE contains the embed, the only thing that counts */
	persisted: boolean;
	shot: DebugShotInfo;
	embed: string;
	headingStored: string;
	headingResolved: string;
	lang: string;
	plan: DebugPlanInfo | null;
	before: string;
	/** what the editor buffer holds afterwards, null when no editor was involved */
	bufferAfter: string | null;
	/** what the note file holds afterwards */
	fileAfter: string;
	expected: string | null;
	entries: TraceEntry[];
}

function entryLines(entry: TraceEntry): string[] {
	const head = "- **" + entry.step + "**";
	if (!entry.value) return [head];
	const oneLine = !entry.value.includes("\n");
	if (oneLine && entry.value.length <= 160) return [head + ": " + entry.value];
	return [head + ":", "", codeBlock(entry.value), ""];
}

/**
 * Renders the whole attempt as a readable markdown note: the outcome first,
 * because that is what one looks at, then the photo, the heading resolution, the
 * plan, the step by step trace, and the note tails before and after.
 */
export function buildDebugReport(input: DebugInput): string {
	const out: string[] = [];

	out.push("# Camera 360Link — last insertion attempt");
	out.push("");
	out.push("Rewritten on every capture that tries to reach a note, so only the latest");
	out.push("attempt is here: take one photo, then read this file.");
	out.push("");

	out.push("## Result");
	out.push("");
	out.push("- outcome: " + input.outcome);
	out.push("- the note file contains the photo: " + (input.persisted ? "yes" : "**no**"));
	out.push("- plugin version: " + input.version);
	out.push("- when: " + input.at);
	out.push("");

	out.push("## The photo");
	out.push("");
	out.push("- embed that had to appear in the note: `" + input.embed + "`");
	out.push("- path on disk: `" + input.shot.finalPath + "`");
	out.push("- raw copy: `" + input.shot.rawPath + "`");
	out.push("- target folder: `" + input.shot.folder + "`");
	out.push("- note title used for the name: `" + input.shot.noteTitle + "`");
	out.push("");

	out.push("## Gallery heading");
	out.push("");
	out.push("- stored in settings: `" + input.headingStored + "`");
	out.push("- resolved for this attempt: `" + input.headingResolved + "`");
	out.push("- interface language: `" + input.lang + "`");
	out.push("");
	out.push("Headings found in the note before the write:");
	out.push("");
	out.push(codeBlock(headingsOf(input.before).join("\n") || "(no headings in the note)"));
	out.push("");

	out.push("## The plan");
	out.push("");
	if (!input.plan) {
		out.push("No plan was produced: the transform returned before planning.");
	} else {
		out.push(
			"- mode: `" +
				input.plan.mode +
				"` — callout = appended inside the existing gallery callout, section = new callout under the existing heading, created = whole section appended at the end of the note",
		);
		out.push("- position: line " + input.plan.line + ", ch " + input.plan.ch);
		out.push("- inserted text:");
		out.push("");
		out.push(codeBlock(input.plan.text));
	}
	out.push("");

	out.push("## Step by step");
	out.push("");
	if (!input.entries.length) out.push("(nothing was recorded)");
	for (const entry of input.entries) out.push(...entryLines(entry));
	out.push("");

	out.push("## Note length");
	out.push("");
	out.push("- before: " + input.before.length + " chars");
	out.push(
		"- in the editor buffer after the write: " +
			(input.bufferAfter === null ? "(no editor involved)" : input.bufferAfter.length + " chars"),
	);
	out.push("- in the note file after the write: " + input.fileAfter.length + " chars");
	out.push(
		"- the plugin wanted: " +
			(input.expected === null ? "(no text was produced)" : input.expected.length + " chars"),
	);
	out.push("");
	if (input.bufferAfter !== null && input.bufferAfter !== input.fileAfter) {
		out.push("The buffer and the file disagree. That is the signature of a change that the");
		out.push("editor accepted and never saved, and it is why the gallery looks empty.");
		out.push("");
	}

	out.push("## Note tail before the write");
	out.push("");
	out.push(codeBlock(tailOf(input.before)));
	out.push("");

	out.push("## Note tail on disk after the write");
	out.push("");
	out.push(codeBlock(tailOf(input.fileAfter)));
	out.push("");

	if (input.bufferAfter !== null && input.bufferAfter !== input.fileAfter) {
		out.push("## Note tail in the editor buffer after the write");
		out.push("");
		out.push(codeBlock(tailOf(input.bufferAfter)));
		out.push("");
	}

	if (input.expected !== null) {
		out.push("## Note tail the plugin wanted");
		out.push("");
		out.push(codeBlock(tailOf(input.expected)));
		out.push("");
	}

	return out.join("\n");
}
