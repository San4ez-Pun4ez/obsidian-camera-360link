import type { Section } from "./insert-plan";
import { applyPlan, findSection, headingLevel, InsertPlan, normalizeHeading } from "./insert-plan";

/**
 * Pure planning for the gallery section. No Obsidian imports, covered by
 * test/gallery-plan.test.ts.
 *
 * The gallery is a callout, not a bare list of embeds:
 *
 * ```markdown
 * ## Gallery
 *
 * > [!cc-gallery]
 * > ![[Camera Captures/Note №1.jpg|400]]
 * > ![[Camera Captures/Note №2.jpg|400]]
 * ```
 *
 * A callout is used because its body is still parsed as markdown, so `![[...]]`
 * embeds keep working, while `styles.css` gets a single `.callout[data-callout]`
 * element to turn into a two column grid. Plain embeds in a section cannot be
 * targeted reliably, and an HTML wrapper would stop the embeds from rendering.
 *
 * All three modes keep exactly one blank line between the heading, the callout and
 * whatever follows, so repeated insertions do not accumulate whitespace.
 */

export const CALLOUT_TYPE = "cc-gallery";

const CALLOUT_HEADER = /^\s*>\s*\[!cc-gallery\]/i;

/** start and end of the callout block, both inclusive line indexes */
export interface CalloutBlock {
	start: number;
	end: number;
}

/**
 * Finds the gallery callout inside a section. A callout is a run of consecutive
 * `>` lines, so the block ends at the first line that is not a quote.
 */
export function findGalleryCallout(lines: string[], section: Section): CalloutBlock | null {
	const from = section.start + 1;
	const to = Math.min(section.end, lines.length);
	for (let i = from; i < to; i++) {
		if (!CALLOUT_HEADER.test(lines[i])) continue;
		let end = i;
		for (let j = i + 1; j < to; j++) {
			if (!/^\s*>/.test(lines[j])) break;
			end = j;
		}
		return { start: i, end };
	}
	return null;
}

/** the `> ` prefix every callout body line needs */
export function quoteLine(text: string): string {
	return "> " + text;
}

/**
 * Appends embeds inside an existing callout, right after its last quoted line.
 * Nothing is inserted at the header itself, so `[!cc-gallery]` stays first.
 */
export function planAppendToCallout(lines: string[], callout: CalloutBlock, embeds: string[]): InsertPlan {
	if (!embeds.length) return { line: callout.end, ch: (lines[callout.end] ?? "").length, text: "" };
	const text = embeds.map((line) => "\n" + quoteLine(line)).join("");
	return { line: callout.end, ch: (lines[callout.end] ?? "").length, text };
}

/**
 * Creates a whole gallery section at the end of the note: heading, blank line,
 * callout header, then the quoted embeds.
 */
export function planCreateGallery(lines: string[], heading: string, embeds: string[]): InsertPlan {
	const body: string[] = [];
	body.push(heading);
	body.push("");
	body.push(quoteLine("[!" + CALLOUT_TYPE + "]"));
	for (const embed of embeds) body.push(quoteLine(embed));

	const lastLine = Math.max(0, lines.length - 1);
	const tail = lines[lastLine] ?? "";
	const prefix = lines.length === 1 && tail.trim() === "" ? "" : "\n\n";
	return { line: lastLine, ch: tail.length, text: prefix + body.join("\n") + "\n" };
}

/**
 * Full decision for one insertion: append into an existing callout, append under
 * an existing heading by creating the callout, or create the section at the end.
 */
export function planGalleryInsertion(
	lines: string[],
	heading: string,
	embeds: string[],
): { plan: InsertPlan; mode: "callout" | "section" | "created" } {
	const section = findSection(lines, heading);

	if (section) {
		const callout = findGalleryCallout(lines, section);
		if (callout) return { plan: planAppendToCallout(lines, callout, embeds), mode: "callout" };

		// heading exists but no callout yet: put one after the last content line of
		// that section, separated from the heading by one blank line
		let insertIdx = section.end;
		while (insertIdx > section.start + 1 && (lines[insertIdx - 1] ?? "").trim() === "") insertIdx -= 1;

		const block: string[] = [quoteLine("[!" + CALLOUT_TYPE + "]")];
		for (const embed of embeds) block.push(quoteLine(embed));

		const lastLine = Math.max(0, insertIdx - 1);
		const hasFollowing = insertIdx < lines.length;
		const suffix = hasFollowing ? "\n" : "\n";

		return {
			plan: { line: lastLine, ch: (lines[lastLine] ?? "").length, text: "\n\n" + block.join("\n") + suffix },
			mode: "section",
		};
	}

	return { plan: planCreateGallery(lines, heading, embeds), mode: "created" };
}

/** applies a plan and returns the new document text */
export function applyGalleryPlan(lines: string[], plan: InsertPlan): string[] {
	return applyPlan(lines, plan);
}

export { findSection, headingLevel, normalizeHeading };
export type { InsertPlan, Section };
